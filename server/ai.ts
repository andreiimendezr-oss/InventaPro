import crypto from 'crypto';
import { FunctionDeclaration, GoogleGenAI, Type, type Content } from '@google/genai';
import { db, mapCategoryRow, mapMovementRow, mapProductRow, type DbStoreRow } from './db.ts';
import type { AiActionProposal, CurrencyCode } from '../src/types/inventory.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('La clave de API de Gemini no está configurada en el servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatMoney(amount: number, currency: string): string {
  const digits = currency === 'COP' || currency === 'CLP' ? 0 : 2;
  return `$${new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount)} ${currency}`;
}

const getInventorySummaryDecl: FunctionDeclaration = {
  name: 'get_inventory_summary',
  description:
    'Obtiene estadísticas en tiempo real del inventario de la tienda: total de productos, disponibles, stock bajo, agotados, próximos a vencer, categorías y valor total invertido.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      includeTopProducts: {
        type: Type.BOOLEAN,
        description: 'Si se deben incluir los productos principales.',
      },
    },
  },
};

const searchProductsDecl: FunctionDeclaration = {
  name: 'search_products',
  description:
    'Busca productos en el inventario del usuario por nombre, SKU, categoría o estado (all, available, low, out, expiring).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Texto de búsqueda por nombre, SKU, marca o categoría.',
      },
      statusFilter: {
        type: Type.STRING,
        description: 'Filtro de estado: all, available, low, out, expiring.',
      },
    },
  },
};

const prepareCreateProductDecl: FunctionDeclaration = {
  name: 'prepare_create_product',
  description:
    'Prepara una tarjeta de confirmación para crear un producto nuevo en la tienda. Úsala únicamente cuando tengas al menos el nombre del producto, precio de compra, precio de venta y cantidad inicial.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: 'Nombre del producto.' },
      sku: { type: Type.STRING, description: 'Código SKU único (opcional, si no se da se genera uno).' },
      brand: { type: Type.STRING, description: 'Marca del producto (opcional).' },
      categoryName: { type: Type.STRING, description: 'Nombre de la categoría (opcional).' },
      purchasePrice: { type: Type.NUMBER, description: 'Precio de compra unitario (>= 0).' },
      salePrice: { type: Type.NUMBER, description: 'Precio de venta unitario (>= 0).' },
      unit: { type: Type.STRING, description: 'Unidad de medida (ej. Unidad, Caja, Kilogramo (kg)).' },
      quantity: { type: Type.INTEGER, description: 'Cantidad inicial disponible (>= 0).' },
      minStock: { type: Type.INTEGER, description: 'Stock mínimo recomendado (por defecto 5).' },
      description: { type: Type.STRING, description: 'Descripción breve del producto.' },
      location: { type: Type.STRING, description: 'Ubicación en tienda o bodega.' },
    },
    required: ['name', 'purchasePrice', 'salePrice', 'quantity'],
  },
};

const prepareCreateCategoryDecl: FunctionDeclaration = {
  name: 'prepare_create_category',
  description: 'Prepara una tarjeta de confirmación para crear una nueva categoría de productos.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: 'Nombre de la nueva categoría.' },
      description: { type: Type.STRING, description: 'Descripción opcional de la categoría.' },
      color: { type: Type.STRING, description: 'Color hex opcional (ej. #2563EB).' },
    },
    required: ['name'],
  },
};

const prepareMovementDecl: FunctionDeclaration = {
  name: 'prepare_movement',
  description:
    'Prepara una tarjeta de confirmación para registrar una entrada, salida o ajuste de inventario sobre un producto existente.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      productQuery: {
        type: Type.STRING,
        description: 'Nombre o SKU del producto existente al que se le aplicará el movimiento.',
      },
      type: {
        type: Type.STRING,
        description: 'Tipo de movimiento: entry (entrada), exit (salida), adjustment (ajuste a cantidad exacta).',
      },
      quantity: {
        type: Type.INTEGER,
        description: 'Cantidad de unidades a sumar, restar, o nueva cantidad total si es adjustment.',
      },
      reason: {
        type: Type.STRING,
        description: 'Motivo del movimiento (ej. Compra a proveedor, Venta, Ajuste de conteo).',
      },
    },
    required: ['productQuery', 'type', 'quantity'],
  },
};

const prepareUpdateProductDecl: FunctionDeclaration = {
  name: 'prepare_update_product',
  description:
    'Prepara una tarjeta de confirmación para actualizar el precio de compra, precio de venta, stock mínimo o ubicación de un producto existente.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      productQuery: { type: Type.STRING, description: 'Nombre o SKU del producto a modificar.' },
      purchasePrice: { type: Type.NUMBER, description: 'Nuevo precio de compra (opcional).' },
      salePrice: { type: Type.NUMBER, description: 'Nuevo precio de venta (opcional).' },
      minStock: { type: Type.INTEGER, description: 'Nuevo stock mínimo (opcional).' },
      location: { type: Type.STRING, description: 'Nueva ubicación (opcional).' },
      name: { type: Type.STRING, description: 'Nuevo nombre del producto (opcional).' },
    },
    required: ['productQuery'],
  },
};

function findProductForStore(storeId: number, query: string) {
  const trimmed = query.trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.store_id = ?`,
    )
    .all(storeId);

  const products = rows.map(mapProductRow);
  const exact = products.find(
    (p) => p.sku.toLowerCase() === trimmed || p.name.toLowerCase() === trimmed,
  );
  if (exact) return exact;

  return (
    products.find(
      (p) => p.name.toLowerCase().includes(trimmed) || p.sku.toLowerCase().includes(trimmed),
    ) ?? null
  );
}

function executeInventoryTool(
  store: DbStoreRow,
  userName: string,
  name: string,
  args: Record<string, any>,
  proposals: AiActionProposal[],
): Record<string, unknown> {
  const storeId = store.id;
  const currency = (store.currency || 'COP') as CurrencyCode;

  if (name === 'get_inventory_summary') {
    const productRows = db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.color AS category_color
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.store_id = ?`,
      )
      .all(storeId)
      .map(mapProductRow);

    const categories = db
      .prepare('SELECT * FROM categories WHERE store_id = ?')
      .all(storeId)
      .map(mapCategoryRow);

    const recentMovements = db
      .prepare('SELECT * FROM movements WHERE store_id = ? ORDER BY id DESC LIMIT 5')
      .all(storeId)
      .map(mapMovementRow);

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const outOfStock = productRows.filter((p) => p.quantity <= 0);
    const lowStock = productRows.filter((p) => p.quantity > 0 && p.quantity <= p.minStock);
    const available = productRows.filter((p) => p.quantity > p.minStock);
    const expiringSoon = productRows.filter((p) => {
      if (!p.expirationDate) return false;
      const exp = new Date(p.expirationDate + 'T00:00:00');
      const diff = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      return diff <= 30;
    });

    const totalCostValue = productRows.reduce((acc, p) => acc + p.purchasePrice * p.quantity, 0);
    const totalSaleValue = productRows.reduce((acc, p) => acc + p.salePrice * p.quantity, 0);
    const totalUnits = productRows.reduce((acc, p) => acc + p.quantity, 0);

    return {
      storeName: store.name,
      currency,
      totalProducts: productRows.length,
      availableProducts: available.length,
      lowStockCount: lowStock.length,
      outOfStockCount: outOfStock.length,
      expiringSoonCount: expiringSoon.length,
      totalCategories: categories.length,
      totalUnits,
      totalCostValueFormatted: formatMoney(totalCostValue, currency),
      totalSaleValueFormatted: formatMoney(totalSaleValue, currency),
      lowStockItems: lowStock.slice(0, 10).map((p) => ({
        name: p.name,
        sku: p.sku,
        quantity: p.quantity,
        minStock: p.minStock,
        unit: p.unit,
      })),
      outOfStockItems: outOfStock.slice(0, 10).map((p) => ({
        name: p.name,
        sku: p.sku,
      })),
      categories: categories.map((c) => c.name),
      recentMovements: recentMovements.map((m) => ({
        productName: m.productName,
        type: m.type,
        quantity: m.quantity,
        createdAt: m.createdAt,
      })),
    };
  }

  if (name === 'search_products') {
    const q = String(args.query ?? '').trim().toLowerCase();
    const statusFilter = String(args.statusFilter ?? 'all').toLowerCase();
    const products = db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.color AS category_color
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.store_id = ?
         ORDER BY p.name ASC`,
      )
      .all(storeId)
      .map(mapProductRow);

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const filtered = products.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.brand} ${p.categoryName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === 'out') return p.quantity <= 0;
      if (statusFilter === 'low') return p.quantity > 0 && p.quantity <= p.minStock;
      if (statusFilter === 'available') return p.quantity > p.minStock;
      if (statusFilter === 'expiring') {
        if (!p.expirationDate) return false;
        const diff = Math.ceil(
          (new Date(p.expirationDate + 'T00:00:00').getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
        );
        return diff <= 30;
      }
      return true;
    });

    return {
      totalFound: filtered.length,
      products: filtered.slice(0, 20).map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        category: p.categoryName ?? 'Sin categoría',
        quantity: p.quantity,
        minStock: p.minStock,
        unit: p.unit,
        purchasePrice: formatMoney(p.purchasePrice, currency),
        salePrice: formatMoney(p.salePrice, currency),
        location: p.location || 'Sin ubicación',
      })),
    };
  }

  if (name === 'prepare_create_product') {
    const productName = String(args.name ?? '').trim();
    if (!productName) {
      return { ok: false, error: 'El nombre del producto es obligatorio.' };
    }
    const purchasePrice = Number(args.purchasePrice);
    const salePrice = Number(args.salePrice);
    const quantity = Math.floor(Number(args.quantity));
    const minStock = args.minStock !== undefined ? Math.max(0, Math.floor(Number(args.minStock))) : 5;

    if (Number.isNaN(purchasePrice) || purchasePrice < 0) {
      return { ok: false, error: 'El precio de compra no puede ser negativo.' };
    }
    if (Number.isNaN(salePrice) || salePrice < 0) {
      return { ok: false, error: 'El precio de venta no puede ser negativo.' };
    }
    if (Number.isNaN(quantity) || quantity < 0) {
      return { ok: false, error: 'La cantidad inicial debe ser mayor o igual a cero.' };
    }

    let sku = String(args.sku ?? '').trim().toUpperCase();
    if (!sku) {
      const prefix = productName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'PROD';
      sku = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const existingSku = db
      .prepare('SELECT id FROM products WHERE store_id = ? AND UPPER(sku) = UPPER(?)')
      .get(storeId, sku);
    if (existingSku) {
      sku = `${sku}-${Math.floor(10 + Math.random() * 89)}`;
    }

    const categoryName = String(args.categoryName ?? '').trim();
    const unit = String(args.unit ?? 'Unidad').trim() || 'Unidad';
    const brand = String(args.brand ?? '').trim();
    const description = String(args.description ?? '').trim();
    const location = String(args.location ?? '').trim();

    const proposal: AiActionProposal = {
      id: crypto.randomUUID(),
      type: 'create_product',
      title: `Crear producto: ${productName}`,
      summary: 'Confirma los datos para guardar este nuevo producto en tu catálogo.',
      details: [
        { label: 'Producto', value: productName },
        { label: 'SKU', value: sku },
        { label: 'Categoría', value: categoryName || 'Sin categoría' },
        { label: 'Precio compra', value: formatMoney(purchasePrice, currency) },
        { label: 'Precio venta', value: formatMoney(salePrice, currency) },
        { label: 'Cantidad inicial', value: `${quantity} ${unit}` },
        { label: 'Stock mínimo', value: `${minStock} ${unit}` },
      ],
      payload: {
        name: productName,
        sku,
        brand,
        categoryName,
        purchasePrice,
        salePrice,
        unit,
        quantity,
        minStock,
        description,
        location,
      },
      status: 'pending',
    };

    proposals.push(proposal);
    return {
      ok: true,
      message: 'Propuesta de creación preparada. Solicita confirmación al usuario antes de guardar.',
    };
  }

  if (name === 'prepare_create_category') {
    const catName = String(args.name ?? '').trim();
    if (!catName) {
      return { ok: false, error: 'El nombre de la categoría es obligatorio.' };
    }

    const existing = db
      .prepare('SELECT id FROM categories WHERE store_id = ? AND LOWER(name) = LOWER(?)')
      .get(storeId, catName);
    if (existing) {
      return { ok: false, error: `La categoría "${catName}" ya existe en tu tienda.` };
    }

    const description = String(args.description ?? '').trim();
    const color = String(args.color ?? '#2563EB').trim() || '#2563EB';

    proposals.push({
      id: crypto.randomUUID(),
      type: 'create_category',
      title: `Crear categoría: ${catName}`,
      summary: 'Confirma para agregar esta categoría a tu tienda.',
      details: [
        { label: 'Nombre', value: catName },
        { label: 'Descripción', value: description || 'Sin descripción' },
      ],
      payload: { name: catName, description, color },
      status: 'pending',
    });

    return {
      ok: true,
      message: 'Propuesta de categoría preparada para confirmación del usuario.',
    };
  }

  if (name === 'prepare_movement') {
    const productQuery = String(args.productQuery ?? '').trim();
    const type = String(args.type ?? '').trim().toLowerCase() as 'entry' | 'exit' | 'adjustment';
    const qty = Math.floor(Number(args.quantity));
    const reason = String(args.reason ?? '').trim() || `Movimiento asistido por InventaPro AI (${userName})`;

    if (!['entry', 'exit', 'adjustment'].includes(type)) {
      return { ok: false, error: 'El tipo de movimiento debe ser entry, exit o adjustment.' };
    }

    const product = findProductForStore(storeId, productQuery);
    if (!product) {
      return {
        ok: false,
        error: `No encontré ningún producto que coincida con "${productQuery}" en tu inventario.`,
      };
    }

    if (Number.isNaN(qty) || (type !== 'adjustment' && qty <= 0) || (type === 'adjustment' && qty < 0)) {
      return { ok: false, error: 'La cantidad ingresada no es válida.' };
    }

    let resulting = product.quantity;
    if (type === 'entry') resulting = product.quantity + qty;
    if (type === 'exit') {
      if (qty > product.quantity) {
        return {
          ok: false,
          error: `No es posible registrar una salida de ${qty} ${product.unit} porque solo hay ${product.quantity} disponibles de "${product.name}".`,
        };
      }
      resulting = product.quantity - qty;
    }
    if (type === 'adjustment') resulting = qty;

    const typeLabel = type === 'entry' ? 'Entrada' : type === 'exit' ? 'Salida' : 'Ajuste de inventario';

    proposals.push({
      id: crypto.randomUUID(),
      type: 'register_movement',
      title: `${typeLabel}: ${product.name}`,
      summary: 'Revisa las cantidades antes de confirmar el movimiento.',
      details: [
        { label: 'Producto', value: `${product.name} (${product.sku})` },
        { label: 'Tipo', value: typeLabel },
        { label: 'Cantidad', value: `${qty} ${product.unit}` },
        { label: 'Stock actual', value: `${product.quantity} ${product.unit}` },
        { label: 'Stock resultante', value: `${resulting} ${product.unit}` },
        { label: 'Motivo', value: reason },
      ],
      payload: {
        productId: product.id,
        type,
        quantity: qty,
        reason,
      },
      status: 'pending',
    });

    return {
      ok: true,
      message: 'Propuesta de movimiento preparada para confirmación del usuario.',
    };
  }

  if (name === 'prepare_update_product') {
    const productQuery = String(args.productQuery ?? '').trim();
    const product = findProductForStore(storeId, productQuery);
    if (!product) {
      return {
        ok: false,
        error: `No encontré ningún producto que coincida con "${productQuery}".`,
      };
    }

    const updates: Record<string, unknown> = {};
    const details: { label: string; value: string }[] = [
      { label: 'Producto', value: `${product.name} (${product.sku})` },
    ];

    if (args.name !== undefined && String(args.name).trim()) {
      updates.name = String(args.name).trim();
      details.push({ label: 'Nuevo nombre', value: String(updates.name) });
    }
    if (args.purchasePrice !== undefined) {
      const p = Number(args.purchasePrice);
      if (Number.isNaN(p) || p < 0) return { ok: false, error: 'El precio de compra no puede ser negativo.' };
      updates.purchasePrice = p;
      details.push({
        label: 'Precio compra',
        value: `${formatMoney(product.purchasePrice, currency)} -> ${formatMoney(p, currency)}`,
      });
    }
    if (args.salePrice !== undefined) {
      const s = Number(args.salePrice);
      if (Number.isNaN(s) || s < 0) return { ok: false, error: 'El precio de venta no puede ser negativo.' };
      updates.salePrice = s;
      details.push({
        label: 'Precio venta',
        value: `${formatMoney(product.salePrice, currency)} -> ${formatMoney(s, currency)}`,
      });
    }
    if (args.minStock !== undefined) {
      const m = Math.floor(Number(args.minStock));
      if (Number.isNaN(m) || m < 0) return { ok: false, error: 'El stock mínimo no puede ser negativo.' };
      updates.minStock = m;
      details.push({ label: 'Stock mínimo', value: `${product.minStock} -> ${m}` });
    }
    if (args.location !== undefined) {
      updates.location = String(args.location).trim();
      details.push({ label: 'Ubicación', value: String(updates.location) || 'Sin ubicación' });
    }

    if (Object.keys(updates).length === 0) {
      return { ok: false, error: 'No se especificaron cambios para actualizar el producto.' };
    }

    proposals.push({
      id: crypto.randomUUID(),
      type: 'update_product',
      title: `Actualizar producto: ${product.name}`,
      summary: 'Confirma los cambios solicitados sobre este producto.',
      details,
      payload: {
        productId: product.id,
        ...updates,
      },
      status: 'pending',
    });

    return {
      ok: true,
      message: 'Propuesta de actualización preparada para confirmación del usuario.',
    };
  }

  return { error: `Herramienta desconocida: ${name}` };
}

export async function runInventoryAiChat(
  store: DbStoreRow,
  userName: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  message: string,
): Promise<{ reply: string; proposals: AiActionProposal[] }> {
  const ai = getAiClient();

  const productCountRow = db
    .prepare('SELECT COUNT(*) AS count FROM products WHERE store_id = ?')
    .get(store.id) as { count: number };
  const categoriesRows = db
    .prepare('SELECT name FROM categories WHERE store_id = ? ORDER BY name ASC')
    .all(store.id) as { name: string }[];

  const systemInstruction = `Eres InventaPro AI, el asistente inteligente integrado en la plataforma InventaPro.
Ayudas exclusivamente al usuario "${userName}" con el inventario de su tienda "${store.name}" (${store.business_type}), cuya moneda de trabajo es ${store.currency}.
Estado actual rápido: ${productCountRow.count} productos registrados; categorías existentes: ${categoriesRows.map((c) => c.name).join(', ') || 'ninguna aún'}.

Reglas obligatorias:
1. Responde siempre en español claro, profesional, conciso y amable.
2. Solo tienes acceso al inventario de esta tienda. Usa las herramientas proporcionadas para consultar datos reales antes de responder cifras. Nunca inventes productos ni cantidades.
3. Cuando el usuario quiera CREAR un producto, CREAR una categoría, REGISTRAR una entrada/salida/ajuste, o ACTUALIZAR un producto:
   - Si faltan datos obligatorios (por ejemplo, precio de compra, precio de venta o cantidad inicial para un producto nuevo), pídelos amablemente antes de preparar la confirmación.
   - Cuando tengas los datos completos, llama a la herramienta \`prepare_*\` correspondiente para generar una tarjeta de confirmación, y explícale al usuario que revise el resumen y haga clic en "Confirmar y guardar".
4. Si el usuario pregunta cómo usar cualquier función de InventaPro (Dashboard, Mis productos, Crear producto, Categorías, Entradas y salidas, Alertas, Reportes PDF/Excel, Datos de mi tienda), explícalo paso a paso de forma práctica.`;

  const contents: Content[] = history.slice(-12).map((item) => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.content }],
  }));

  contents.push({
    role: 'user',
    parts: [{ text: message }],
  });

  const tools = [
    {
      functionDeclarations: [
        getInventorySummaryDecl,
        searchProductsDecl,
        prepareCreateProductDecl,
        prepareCreateCategoryDecl,
        prepareMovementDecl,
        prepareUpdateProductDecl,
      ],
    },
  ];

  const proposals: AiActionProposal[] = [];

  for (let step = 0; step < 4; step++) {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        tools,
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      return {
        reply: response.text?.trim() || 'Listo. ¿En qué más te puedo ayudar con tu inventario?',
        proposals,
      };
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts = functionCalls.map((call) => {
      const result = executeInventoryTool(
        store,
        userName,
        call.name ?? '',
        (call.args as Record<string, unknown>) ?? {},
        proposals,
      );

      return {
        functionResponse: {
          id: call.id,
          name: call.name ?? '',
          response: result,
        },
      };
    });

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  return {
    reply: 'He procesado tu solicitud. Revisa la información en pantalla o dime si deseas realizar otro ajuste.',
    proposals,
  };
}
