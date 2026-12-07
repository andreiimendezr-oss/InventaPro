import { useState } from 'react';
import {
  PackagePlus,
  Upload,
  Plus,
  RotateCcw,
  Save,
  AlertCircle,
  CheckCircle2,
  Wand2,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  UNITS_OF_MEASURE,
  type Category,
  type Product,
  type Store,
} from '../types/inventory.ts';
import { apiRequest, ApiError, uploadImageFile } from '../utils/api.ts';

interface ProductFormViewProps {
  store: Store;
  categories: Category[];
  initialProduct?: Product | null;
  onCategoryCreated: (category: Category) => void;
  onSaved: (product: Product, isEdit: boolean) => void;
  onCancel: () => void;
}

export function ProductFormView({
  store,
  categories,
  initialProduct = null,
  onCategoryCreated,
  onSaved,
  onCancel,
}: ProductFormViewProps) {
  const isEdit = Boolean(initialProduct);

  const [name, setName] = useState(initialProduct?.name ?? '');
  const [sku, setSku] = useState(initialProduct?.sku ?? '');
  const [barcode, setBarcode] = useState(initialProduct?.barcode ?? '');
  const [description, setDescription] = useState(initialProduct?.description ?? '');
  const [brand, setBrand] = useState(initialProduct?.brand ?? '');
  const [categoryId, setCategoryId] = useState<string>(
    initialProduct?.categoryId ? String(initialProduct.categoryId) : '',
  );
  const [imageUrl, setImageUrl] = useState(initialProduct?.imageUrl ?? '');
  const [purchasePrice, setPurchasePrice] = useState(
    initialProduct ? String(initialProduct.purchasePrice) : '',
  );
  const [salePrice, setSalePrice] = useState(
    initialProduct ? String(initialProduct.salePrice) : '',
  );
  const [unit, setUnit] = useState(initialProduct?.unit ?? 'Unidad');
  const [quantity, setQuantity] = useState(
    initialProduct ? String(initialProduct.quantity) : '0',
  );
  const [minStock, setMinStock] = useState(
    initialProduct ? String(initialProduct.minStock) : '5',
  );
  const [maxStock, setMaxStock] = useState(
    initialProduct?.maxStock !== null && initialProduct?.maxStock !== undefined
      ? String(initialProduct.maxStock)
      : '',
  );
  const [expirationDate, setExpirationDate] = useState(initialProduct?.expirationDate ?? '');
  const [location, setLocation] = useState(initialProduct?.location ?? '');

  // Inline category creation inside the form
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState(CATEGORY_COLORS[0]);
  const [creatingCategory, setCreatingCategory] = useState(false);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleGenerateSku = () => {
    const clean = name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'PROD';
    const random = Math.floor(1000 + Math.random() * 9000);
    setSku(`${clean}-${random}`);
  };

  const handleClear = () => {
    setName('');
    setSku('');
    setBarcode('');
    setDescription('');
    setBrand('');
    setCategoryId('');
    setImageUrl('');
    setPurchasePrice('');
    setSalePrice('');
    setUnit('Unidad');
    setQuantity('0');
    setMinStock('5');
    setMaxStock('');
    setExpirationDate('');
    setLocation('');
    setError('');
    setInfoMsg('');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingImage(true);
    try {
      const url = await uploadImageFile(file);
      setImageUrl(url);
    } catch (err: any) {
      setError(err?.message || 'No se pudo subir la fotografía.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateInlineCategory = async () => {
    if (newCategoryName.trim().length < 2) {
      setError('El nombre de la nueva categoría debe tener al menos 2 caracteres.');
      return;
    }
    setError('');
    setCreatingCategory(true);
    try {
      const res = await apiRequest<{ category: Category }>('/api/categories', {
        method: 'POST',
        body: {
          name: newCategoryName.trim(),
          description: '',
          color: newCategoryColor,
        },
      });
      onCategoryCreated(res.category);
      setCategoryId(String(res.category.id));
      setNewCategoryName('');
      setShowNewCategory(false);
      setInfoMsg(`Categoría "${res.category.name}" creada y seleccionada.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear la categoría.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    const trimmedName = name.trim();
    const trimmedSku = sku.trim().toUpperCase();
    const pPrice = Number(purchasePrice === '' ? 0 : purchasePrice);
    const sPrice = Number(salePrice === '' ? 0 : salePrice);
    const qty = Number(quantity === '' ? 0 : quantity);
    const min = Number(minStock === '' ? 0 : minStock);

    if (!trimmedName) {
      setError('El nombre del producto es obligatorio.');
      return;
    }
    if (!trimmedSku) {
      setError('El código SKU es obligatorio.');
      return;
    }
    if (Number.isNaN(pPrice) || pPrice < 0) {
      setError('El precio de compra no puede ser negativo.');
      return;
    }
    if (Number.isNaN(sPrice) || sPrice < 0) {
      setError('El precio de venta no puede ser negativo.');
      return;
    }
    if (!isEdit && (Number.isNaN(qty) || qty < 0)) {
      setError('La cantidad inicial disponible debe ser igual o superior a cero.');
      return;
    }
    if (Number.isNaN(min) || min < 0) {
      setError('El stock mínimo no puede ser negativo.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: trimmedName,
        sku: trimmedSku,
        barcode: barcode.trim(),
        description: description.trim(),
        brand: brand.trim(),
        categoryId: categoryId ? Number(categoryId) : null,
        imageUrl,
        purchasePrice: pPrice,
        salePrice: sPrice,
        unit,
        minStock: Math.floor(min),
        maxStock: maxStock.trim() !== '' ? Math.max(0, Math.floor(Number(maxStock))) : null,
        expirationDate: expirationDate.trim() || null,
        location: location.trim(),
      };

      if (!isEdit) {
        payload.quantity = Math.floor(qty);
      }

      const endpoint = isEdit ? `/api/products/${initialProduct!.id}` : '/api/products';
      const method = isEdit ? 'PUT' : 'POST';
      const res = await apiRequest<{ product: Product }>(endpoint, { method, body: payload });
      onSaved(res.product, isEdit);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el producto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      {!isEdit && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
              <PackagePlus className="w-4 h-4" />
              <span>Registro manual desde cero</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
              Crear nuevo producto
            </h1>
            <p className="text-sm text-slate-500">
              Agrega un artículo completo al catálogo de {store.name}.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {infoMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{infoMsg}</span>
        </div>
      )}

      {/* 1. Información básica */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            1. Información básica
          </h2>
          <p className="text-xs text-slate-500">Identificación, categoría y fotografía del producto</p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Nombre del producto *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Arroz Diana 500g, Camiseta Oxford Azul, Taladro Percutor..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Código SKU o código interno *
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="EJ. ARR-1001"
                className="flex-1 px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleGenerateSku}
                title="Generar SKU automático"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Generar</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Código de barras (opcional)
            </label>
            <input
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Ej. 7701234567890"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Marca</label>
            <input
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Ej. Diana, Bosch, Genérico..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-slate-700">Categoría</label>
              <button
                type="button"
                onClick={() => setShowNewCategory((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showNewCategory ? 'Cancelar nueva' : 'Nueva categoría'}</span>
              </button>
            </div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Sin categoría asignada</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {showNewCategory && (
            <div className="sm:col-span-2 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                Crear categoría rápida para tu tienda
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nombre de la categoría (ej. Bebidas)"
                  className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <div className="flex items-center gap-1.5">
                  {CATEGORY_COLORS.slice(0, 6).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCategoryColor(c)}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        newCategoryColor === c ? 'border-slate-900 scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCreateInlineCategory}
                  disabled={creatingCategory}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  {creatingCategory ? 'Guardando...' : 'Crear y seleccionar'}
                </button>
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Descripción del producto
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Características, presentación, talla, especificaciones..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Fotografía del producto (opcional)
            </label>
            <div className="flex flex-wrap items-center gap-4">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={name || 'Vista previa del producto'}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-lg object-cover border border-slate-200 bg-slate-50"
                />
              ) : (
                <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 text-xs">
                  Sin foto
                </div>
              )}
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? 'Subiendo...' : 'Subir fotografía'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageUpload}
                    disabled={uploadingImage}
                    className="hidden"
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Eliminar foto
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Información comercial */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            2. Información comercial
          </h2>
          <p className="text-xs text-slate-500">Costos y precios en {store.currency}</p>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Precio de compra ({store.currency}) *
            </label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              placeholder="0"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Precio de venta ({store.currency}) *
            </label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="0"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Unidad de medida
            </label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {UNITS_OF_MEASURE.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3. Información del inventario */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            3. Información del inventario
          </h2>
          <p className="text-xs text-slate-500">Existencias, umbrales de alerta y ubicación</p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {!isEdit ? (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Cantidad inicial disponible *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Cantidad actual
              </label>
              <input
                type="text"
                disabled
                value={`${initialProduct!.quantity} ${unit}`}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-100 border border-slate-200 text-slate-600 rounded-lg"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Para cambiar existencias usa Entradas y salidas.
              </p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Stock mínimo (alerta) *
            </label>
            <input
              type="number"
              min="0"
              step="1"
              required
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Stock máximo (opcional)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={maxStock}
              onChange={(e) => setMaxStock(e.target.value)}
              placeholder="Para alertas de exceso"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Fecha de vencimiento (opcional)
            </label>
            <input
              type="date"
              value={expirationDate}
              onChange={(e) => setExpirationDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Ubicación dentro de la tienda o bodega (opcional)
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ej. Pasillo 2, Estante B, Vitrina principal"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Form Actions */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {!isEdit && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Limpiar formulario</span>
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving || uploadingImage}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Guardar producto'}</span>
        </button>
      </div>
    </form>
  );
}
