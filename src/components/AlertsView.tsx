import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  XCircle,
  Clock,
  CheckCircle2,
  Layers,
  ArrowUpRight,
} from 'lucide-react';
import type { NavSection, Product, Store } from '../types/inventory.ts';
import {
  formatDateOnly,
  formatNumber,
  getDaysUntilExpiration,
  getProductStockStatus,
  isExcessStock,
  isExpiringSoon,
} from '../utils/format.ts';

interface AlertsViewProps {
  store: Store;
  products: Product[];
  onNavigate: (section: NavSection) => void;
}

type AlertTab = 'all-alerts' | 'low' | 'out' | 'expiring' | 'excess' | 'healthy';

export function AlertsView({ store, products, onNavigate }: AlertsViewProps) {
  const [tab, setTab] = useState<AlertTab>('all-alerts');

  const categorized = useMemo(() => {
    const out = products.filter((p) => getProductStockStatus(p) === 'out');
    const low = products.filter((p) => getProductStockStatus(p) === 'low');
    const expiring = products.filter((p) => isExpiringSoon(p));
    const excess = products.filter((p) => isExcessStock(p));
    const healthy = products.filter(
      (p) => getProductStockStatus(p) === 'available' && !isExpiringSoon(p) && !isExcessStock(p),
    );
    const alertIds = new Set([...out, ...low, ...expiring, ...excess].map((p) => p.id));
    const allAlerts = products.filter((p) => alertIds.has(p.id));
    return { out, low, expiring, excess, healthy, allAlerts };
  }, [products]);

  const visibleList = useMemo(() => {
    if (tab === 'low') return categorized.low;
    if (tab === 'out') return categorized.out;
    if (tab === 'expiring') return categorized.expiring;
    if (tab === 'excess') return categorized.excess;
    if (tab === 'healthy') return categorized.healthy;
    return categorized.allAlerts;
  }, [tab, categorized]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Alertas de inventario</h1>
          <p className="text-sm text-slate-500">
            Monitoreo automático de stock bajo, agotados, vencimientos y excesos en {store.name}.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('movements')}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowUpRight className="w-4 h-4" />
          <span>Registrar reposición</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-red-700">
            <XCircle className="w-4 h-4" />
            <span>Agotados</span>
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {categorized.out.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <AlertTriangle className="w-4 h-4" />
            <span>Stock bajo</span>
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {categorized.low.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-700">
            <Clock className="w-4 h-4" />
            <span>Próximos a vencer</span>
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {categorized.expiring.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
            <Layers className="w-4 h-4" />
            <span>Exceso</span>
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {categorized.excess.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            <span>Suficientes</span>
          </div>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {categorized.healthy.length}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit">
        {(
          [
            { id: 'all-alerts', label: `Todas las alertas (${categorized.allAlerts.length})` },
            { id: 'out', label: `Agotados (${categorized.out.length})` },
            { id: 'low', label: `Stock bajo (${categorized.low.length})` },
            { id: 'expiring', label: `Por vencer (${categorized.expiring.length})` },
            { id: 'excess', label: `Exceso (${categorized.excess.length})` },
            { id: 'healthy', label: `Suficientes (${categorized.healthy.length})` },
          ] as { id: AlertTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Alert List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {visibleList.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <p className="font-display text-base font-semibold text-slate-900">
              Sin alertas en esta categoría
            </p>
            <p className="text-xs text-slate-500">
              Todos tus productos cumplen con los parámetros configurados para esta vista.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4 text-right">Existencia</th>
                  <th className="py-3 px-4 text-right">Stock mínimo</th>
                  <th className="py-3 px-4">Vencimiento</th>
                  <th className="py-3 px-4">Indicador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleList.map((p) => {
                  const status = getProductStockStatus(p);
                  const expiring = isExpiringSoon(p);
                  const daysLeft = getDaysUntilExpiration(p.expirationDate);
                  const excess = isExcessStock(p);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">{p.name}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{p.sku}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                        {formatNumber(p.quantity)} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatNumber(p.minStock)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                        {p.expirationDate ? (
                          <span>
                            {formatDateOnly(p.expirationDate)}{' '}
                            {daysLeft !== null && daysLeft <= 30 && (
                              <span className="text-orange-700 font-semibold">
                                ({daysLeft <= 0 ? 'Vencido' : `${daysLeft}d`})
                              </span>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-3">
                          {status === 'out' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                              <XCircle className="w-3.5 h-3.5" />
                              Agotado
                            </span>
                          )}
                          {status === 'low' && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Stock bajo
                            </span>
                          )}
                          {expiring && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700">
                              <Clock className="w-3.5 h-3.5" />
                              Próximo a vencer
                            </span>
                          )}
                          {excess && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                              <Layers className="w-3.5 h-3.5" />
                              Exceso de inventario
                            </span>
                          )}
                          {status === 'available' && !expiring && !excess && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Existencias suficientes
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
