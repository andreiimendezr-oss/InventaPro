import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  Search,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { InventoryMovement, MovementType, Product, Store } from '../types/inventory.ts';
import { apiRequest, ApiError } from '../utils/api.ts';
import { formatDateTime, formatNumber } from '../utils/format.ts';

interface MovementsViewProps {
  store: Store;
  products: Product[];
  movements: InventoryMovement[];
  onMovementSaved: () => void;
}

export function MovementsView({
  store,
  products,
  movements,
  onMovementSaved,
}: MovementsViewProps) {
  const [productId, setProductId] = useState<string>(products[0] ? String(products[0].id) : '');
  const [type, setType] = useState<MovementType>('entry');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [filterType, setFilterType] = useState<'all' | MovementType>('all');
  const [search, setSearch] = useState('');

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === productId) ?? products[0] ?? null,
    [products, productId],
  );

  const numericQty = Math.floor(Number(quantity || 0));
  const previewResult = useMemo(() => {
    if (!selectedProduct || Number.isNaN(numericQty)) return null;
    if (type === 'entry') return selectedProduct.quantity + Math.max(0, numericQty);
    if (type === 'exit') return selectedProduct.quantity - Math.max(0, numericQty);
    return Math.max(0, numericQty);
  }, [selectedProduct, type, numericQty]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (filterType !== 'all' && m.type !== filterType) return false;
      if (q) {
        const hay = `${m.productName} ${m.productSku ?? ''} ${m.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [movements, filterType, search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setError('');
    setSuccess('');

    if (Number.isNaN(numericQty) || (type !== 'adjustment' && numericQty <= 0) || (type === 'adjustment' && numericQty < 0)) {
      setError('Ingresa una cantidad válida.');
      return;
    }

    if (type === 'exit' && numericQty > selectedProduct.quantity) {
      setError(
        `No puedes registrar una salida de ${numericQty} ${selectedProduct.unit}. Disponibles: ${selectedProduct.quantity}.`,
      );
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/movements', {
        method: 'POST',
        body: {
          productId: selectedProduct.id,
          type,
          quantity: numericQty,
          reason: reason.trim(),
        },
      });
      setReason('');
      setQuantity('1');
      setSuccess(`Movimiento registrado correctamente sobre "${selectedProduct.name}".`);
      onMovementSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Entradas y salidas</h1>
        <p className="text-sm text-slate-500">
          Registra ingresos, ventas o salidas y ajustes de inventario en {store.name}.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Movement Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ArrowLeftRight className="w-4 h-4 text-blue-600" />
            <span>Registrar movimiento</span>
          </div>

          {products.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              Primero crea al menos un producto para registrar entradas o salidas.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Producto *
                </label>
                <select
                  value={selectedProduct ? String(selectedProduct.id) : ''}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {products.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.sku}) — Stock: {p.quantity}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Tipo de movimiento *
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                  {(['entry', 'exit', 'adjustment'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors ${
                        type === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t === 'entry' ? 'Entrada' : t === 'exit' ? 'Salida' : 'Ajuste'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  {type === 'adjustment' ? 'Nueva cantidad exacta *' : 'Cantidad *'}
                </label>
                <input
                  type="number"
                  min={type === 'adjustment' ? '0' : '1'}
                  step="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {selectedProduct && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                  <div>
                    <span className="text-slate-500">Actual: </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatNumber(selectedProduct.quantity)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Resultante: </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        previewResult !== null && previewResult < 0 ? 'text-red-600' : 'text-blue-700'
                      }`}
                    >
                      {previewResult !== null ? formatNumber(previewResult) : '—'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Motivo</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ej. Compra factura #204, venta mostrador, merma..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {saving ? 'Registrando...' : 'Guardar movimiento'}
              </button>
            </>
          )}
        </form>

        {/* Movement History */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:px-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Historial de movimientos ({filteredMovements.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar producto o motivo..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'all' | MovementType)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="all">Todos los tipos</option>
                <option value="entry">Entradas</option>
                <option value="exit">Salidas</option>
                <option value="adjustment">Ajustes</option>
              </select>
            </div>
          </div>

          {filteredMovements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No hay movimientos registrados que coincidan con el filtro.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Producto</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4 text-right">Cantidad</th>
                    <th className="py-3 px-4 text-right">Anterior</th>
                    <th className="py-3 px-4 text-right">Resultante</th>
                    <th className="py-3 px-4">Motivo</th>
                    <th className="py-3 px-4 text-right">Fecha y hora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{m.productName}</p>
                        {m.productSku && (
                          <p className="text-[11px] font-mono text-slate-500">{m.productSku}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {m.type === 'entry' && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            Entrada
                          </span>
                        )}
                        {m.type === 'exit' && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                            <ArrowDownRight className="w-3.5 h-3.5" />
                            Salida
                          </span>
                        )}
                        {m.type === 'adjustment' && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Ajuste
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(m.quantity)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatNumber(m.previousQuantity)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatNumber(m.resultingQuantity)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[220px] truncate">
                        {m.reason}
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(m.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
