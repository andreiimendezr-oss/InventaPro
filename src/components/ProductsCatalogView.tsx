import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  LayoutGrid,
  List,
  Pencil,
  Trash2,
  Eye,
  ArrowLeftRight,
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  X,
} from 'lucide-react';
import type { Category, InventoryMovement, Product, Store } from '../types/inventory.ts';
import {
  formatCurrency,
  formatDateOnly,
  formatDateTime,
  formatNumber,
  getProductStockStatus,
  isExpiringSoon,
} from '../utils/format.ts';
import { apiRequest, ApiError } from '../utils/api.ts';
import { ProductFormView } from './ProductFormView.tsx';

interface ProductsCatalogViewProps {
  store: Store;
  products: Product[];
  categories: Category[];
  onCreateNew: () => void;
  onCategoryCreated: (category: Category) => void;
  onProductUpdated: (product: Product) => void;
  onProductDeleted: (productId: number) => void;
  onMovementRecorded: () => void;
}

type AvailabilityFilter = 'all' | 'available' | 'low' | 'out' | 'expiring';
type SortBy = 'name-asc' | 'sale-desc' | 'sale-asc' | 'qty-desc' | 'qty-asc';

function StatusLabel({ product }: { product: Product }) {
  const status = getProductStockStatus(product);
  const expiring = isExpiringSoon(product);

  if (status === 'out') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Agotado</span>
      </span>
    );
  }
  if (status === 'low') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Stock bajo</span>
      </span>
    );
  }
  if (expiring) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Próximo a vencer</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>Disponible</span>
    </span>
  );
}

export function ProductsCatalogView({
  store,
  products,
  categories,
  onCreateNew,
  onCategoryCreated,
  onProductUpdated,
  onProductDeleted,
  onMovementRecorded,
}: ProductsCatalogViewProps) {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name-asc');

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailMovements, setDetailMovements] = useState<InventoryMovement[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [movementProduct, setMovementProduct] = useState<Product | null>(null);
  const [movType, setMovType] = useState<'entry' | 'exit' | 'adjustment'>('entry');
  const [movQty, setMovQty] = useState('1');
  const [movReason, setMovReason] = useState('');
  const [movError, setMovError] = useState('');
  const [movSaving, setMovSaving] = useState(false);

  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.barcode} ${p.brand}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (categoryFilter === 'none' && p.categoryId !== null) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'none' && String(p.categoryId) !== categoryFilter) {
        return false;
      }

      const status = getProductStockStatus(p);
      if (availabilityFilter === 'available' && status !== 'available') return false;
      if (availabilityFilter === 'low' && status !== 'low') return false;
      if (availabilityFilter === 'out' && status !== 'out') return false;
      if (availabilityFilter === 'expiring' && !isExpiringSoon(p)) return false;

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'name-asc') return a.name.localeCompare(b.name, 'es');
      if (sortBy === 'sale-desc') return b.salePrice - a.salePrice;
      if (sortBy === 'sale-asc') return a.salePrice - b.salePrice;
      if (sortBy === 'qty-desc') return b.quantity - a.quantity;
      if (sortBy === 'qty-asc') return a.quantity - b.quantity;
      return 0;
    });

    return list;
  }, [products, search, categoryFilter, availabilityFilter, sortBy]);

  const openDetails = async (product: Product) => {
    setDetailProduct(product);
    setLoadingDetails(true);
    try {
      const res = await apiRequest<{ product: Product; movements: InventoryMovement[] }>(
        `/api/products/${product.id}`,
      );
      setDetailProduct(res.product);
      setDetailMovements(res.movements);
    } catch {
      setDetailMovements([]);
    } finally {
      setLoadingDetails(false);
    }
  };

  const openQuickMovement = (product: Product) => {
    setMovementProduct(product);
    setMovType('entry');
    setMovQty('1');
    setMovReason('');
    setMovError('');
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementProduct) return;
    setMovError('');
    const qty = Math.floor(Number(movQty));
    if (Number.isNaN(qty) || (movType !== 'adjustment' && qty <= 0) || (movType === 'adjustment' && qty < 0)) {
      setMovError('Ingresa una cantidad válida.');
      return;
    }
    if (movType === 'exit' && qty > movementProduct.quantity) {
      setMovError(
        `No puedes retirar ${qty} unidades. Disponibles actualmente: ${movementProduct.quantity}.`,
      );
      return;
    }

    setMovSaving(true);
    try {
      await apiRequest('/api/movements', {
        method: 'POST',
        body: {
          productId: movementProduct.id,
          type: movType,
          quantity: qty,
          reason: movReason.trim(),
        },
      });
      setMovementProduct(null);
      onMovementRecorded();
    } catch (err) {
      setMovError(err instanceof ApiError ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setMovSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingProduct) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/products/${deletingProduct.id}`, { method: 'DELETE' });
      const deletedId = deletingProduct.id;
      setDeletingProduct(null);
      onProductDeleted(deletedId);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Mis productos</h1>
          <p className="text-sm text-slate-500">
            {formatNumber(products.length)} productos en {store.name}
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Crear nuevo producto</span>
        </button>
      </div>

      {/* Filters & Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, SKU, código o marca..."
              className="w-full pl-10 pr-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Todas las categorías</option>
              <option value="none">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value as AvailabilityFilter)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Cualquier estado</option>
              <option value="available">Disponibles</option>
              <option value="low">Stock bajo</option>
              <option value="out">Agotados</option>
              <option value="expiring">Próximos a vencer</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="name-asc">Nombre (A–Z)</option>
              <option value="sale-desc">Mayor precio</option>
              <option value="sale-asc">Menor precio</option>
              <option value="qty-desc">Mayor cantidad</option>
              <option value="qty-asc">Menor cantidad</option>
            </select>
          </div>

          <div className="lg:col-span-1 flex justify-end">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Vista de tabla"
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                title="Vista de tarjetas"
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {products.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Package className="w-7 h-7" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Tu catálogo está vacío
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Crea tu primer producto manualmente para empezar a controlar existencias, precios y movimientos en tu tienda.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Crear nuevo producto</span>
          </button>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No hay productos que coincidan con los filtros seleccionados.
        </div>
      ) : viewMode === 'table' ? (
        /* Table View */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Categoría</th>
                  <th className="py-3 px-4 text-right">Compra</th>
                  <th className="py-3 px-4 text-right">Venta</th>
                  <th className="py-3 px-4 text-right">Disponible</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-[200px]">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate max-w-[220px]">{p.name}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {p.brand ? `${p.brand} · ` : ''}
                            {p.unit}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{p.sku}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {p.categoryName ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: p.categoryColor || '#2563EB' }}
                          />
                          <span>{p.categoryName}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Sin categoría</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatCurrency(p.purchasePrice, store.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatCurrency(p.salePrice, store.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatNumber(p.quantity)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel product={p} />
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openDetails(p)}
                          title="Consultar detalles"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickMovement(p)}
                          title="Entrada o salida rápida"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <ArrowLeftRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProduct(p)}
                          title="Editar producto"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingProduct(p)}
                          title="Eliminar producto"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Cards View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredProducts.map((p) => (
            <div
              key={p.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] bg-slate-100 border-b border-slate-200 relative overflow-hidden flex items-center justify-center">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Package className="w-10 h-10 text-slate-300" />
                  )}
                </div>

                <div className="p-4 space-y-2.5">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                    <span className="font-mono">{p.sku}</span>
                    <span>·</span>
                    <span className="truncate">{p.categoryName ?? 'Sin categoría'}</span>
                  </div>

                  <h3 className="font-display font-semibold text-slate-900 truncate" title={p.name}>
                    {p.name}
                  </h3>

                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <p className="text-[11px] text-slate-500">Precio venta</p>
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatCurrency(p.salePrice, store.currency)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">Existencias</p>
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {formatNumber(p.quantity)} {p.unit}
                      </p>
                    </div>
                  </div>

                  <div className="pt-1">
                    <StatusLabel product={p} />
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openQuickMovement(p)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Mover stock
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openDetails(p)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-white"
                    title="Ver detalles"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingProduct(p)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-white"
                    title="Editar"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingProduct(p)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-white"
                    title="Eliminar"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Editar producto: {editingProduct.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <ProductFormView
                store={store}
                categories={categories}
                initialProduct={editingProduct}
                onCategoryCreated={onCategoryCreated}
                onSaved={(updated) => {
                  setEditingProduct(null);
                  onProductUpdated(updated);
                }}
                onCancel={() => setEditingProduct(null)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {detailProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">{detailProduct.name}</h2>
                <p className="text-xs font-mono text-slate-500">SKU: {detailProduct.sku}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="flex flex-col sm:flex-row gap-5">
                {detailProduct.imageUrl ? (
                  <img
                    src={detailProduct.imageUrl}
                    alt={detailProduct.name}
                    referrerPolicy="no-referrer"
                    className="w-28 h-28 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="w-8 h-8" />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 flex-1 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Categoría</p>
                    <p className="font-medium text-slate-900">{detailProduct.categoryName || 'Sin categoría'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Marca</p>
                    <p className="font-medium text-slate-900">{detailProduct.brand || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Precio compra</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(detailProduct.purchasePrice, store.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Precio venta</p>
                    <p className="font-mono font-semibold text-blue-700 tabular-nums">
                      {formatCurrency(detailProduct.salePrice, store.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Cantidad disponible</p>
                    <p className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatNumber(detailProduct.quantity)} {detailProduct.unit}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Stock mínimo</p>
                    <p className="font-mono text-slate-700 tabular-nums">
                      {formatNumber(detailProduct.minStock)} {detailProduct.unit}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Vencimiento</p>
                    <p className="text-slate-700 tabular-nums">{formatDateOnly(detailProduct.expirationDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Ubicación</p>
                    <p className="text-slate-700">{detailProduct.location || '—'}</p>
                  </div>
                </div>
              </div>

              {detailProduct.description && (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">
                  {detailProduct.description}
                </div>
              )}

              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                  Historial reciente de movimientos
                </h3>
                {loadingDetails ? (
                  <p className="text-xs text-slate-500">Cargando movimientos...</p>
                ) : detailMovements.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin movimientos registrados para este producto.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">Tipo</th>
                          <th className="py-2 px-3 text-right">Cant.</th>
                          <th className="py-2 px-3 text-right">Anterior → Final</th>
                          <th className="py-2 px-3">Motivo</th>
                          <th className="py-2 px-3 text-right">Fecha</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detailMovements.map((m) => (
                          <tr key={m.id}>
                            <td className="py-2 px-3 font-medium">
                              {m.type === 'entry' ? 'Entrada' : m.type === 'exit' ? 'Salida' : 'Ajuste'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{m.quantity}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {m.previousQuantity} → {m.resultingQuantity}
                            </td>
                            <td className="py-2 px-3 text-slate-600">{m.reason}</td>
                            <td className="py-2 px-3 text-right text-slate-500">{formatDateTime(m.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Movement Modal */}
      {movementProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMovement}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Mover inventario</h2>
                <p className="text-xs text-slate-500">
                  {movementProduct.name} · Stock actual: {movementProduct.quantity} {movementProduct.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovementProduct(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {movError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {movError}
              </div>
            )}

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {(['entry', 'exit', 'adjustment'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMovType(t)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    movType === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t === 'entry' ? 'Entrada' : t === 'exit' ? 'Salida' : 'Ajuste'}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {movType === 'adjustment' ? 'Nueva cantidad total' : 'Cantidad'}
              </label>
              <input
                type="number"
                min={movType === 'adjustment' ? '0' : '1'}
                step="1"
                required
                value={movQty}
                onChange={(e) => setMovQty(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Motivo</label>
              <input
                type="text"
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                placeholder="Ej. Compra a proveedor, venta, conteo físico"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMovementProduct(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={movSaving}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg"
              >
                {movSaving ? 'Guardando...' : 'Confirmar movimiento'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-900">Eliminar producto</h2>
            <p className="text-sm text-slate-600">
              ¿Seguro que deseas eliminar <strong>{deletingProduct.name}</strong> ({deletingProduct.sku})? También se eliminará su historial de movimientos. Esta acción no se puede deshacer.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={deleting}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
              >
                {deleting ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
