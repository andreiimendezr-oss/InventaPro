import { useState } from 'react';
import {
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Tags,
  Wallet,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  Bot,
} from 'lucide-react';
import type { DashboardSummary, NavSection, Store } from '../types/inventory.ts';
import { formatCurrency, formatDateTime, formatNumber } from '../utils/format.ts';
import { StoreLogoBadge } from './BrandLogo.tsx';

interface DashboardViewProps {
  store: Store;
  summary: DashboardSummary | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
}

export function DashboardView({ store, summary, loading, onNavigate }: DashboardViewProps) {
  const [hoveredCatIndex, setHoveredCatIndex] = useState<number | null>(null);

  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-20 bg-white border border-slate-200 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-28 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-slate-200 rounded-xl" />
          <div className="h-72 bg-white border border-slate-200 rounded-xl" />
        </div>
      </div>
    );
  }

  // Empty State when no products exist yet
  if (!summary || summary.totalProducts === 0) {
    return (
      <div className="space-y-6">
        {/* Store Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <StoreLogoBadge logoUrl={store.logoUrl} storeName={store.name} size="lg" />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">{store.name}</h1>
              <p className="text-sm text-slate-500">
                {store.businessType} · Moneda: {store.currency} · {summary?.totalCategories ?? 0} categorías
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('create-product')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Crear nuevo producto</span>
          </button>
        </div>

        {/* Empty State Hero */}
        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600">
              <Package className="w-4 h-4" />
              <span>Espacio de inventario listo</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight [text-wrap:balance]">
              Tu inventario comienza aquí. Crea tu primer producto y empieza a organizar tu negocio
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              InventaPro no impone catálogos prefabricados. Registra tus propios artículos con sus precios, códigos SKU, categorías y existencias iniciales, o pídele ayuda a InventaPro AI.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('create-product')}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Crear mi primer producto</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('categories')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Tags className="w-4 h-4" />
                <span>Crear categorías</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-violet-50 hover:bg-violet-100 text-violet-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Bot className="w-4 h-4" />
                <span>Usar InventaPro AI</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
              <img
                src="/src/assets/images/empty_inventory_illustration_1796659385203.jpg"
                alt="Ilustración de inicio de inventario en InventaPro"
                referrerPolicy="no-referrer"
                className="w-full h-auto object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Donut Chart geometry
  const totalCatProducts = summary.categoryDistribution.reduce((sum, c) => sum + c.productCount, 0) || 1;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  // Bar & Line Chart series (show last 14 days for crisp readability)
  const recentDays = summary.monthlySeries.slice(-14);
  const maxDayQty = Math.max(
    1,
    ...recentDays.map((d) => Math.max(d.entries, d.exits)),
  );

  // Full 30-day area line chart
  const monthDays = summary.monthlySeries;
  const maxMonthTotal = Math.max(
    1,
    ...monthDays.map((d) => d.entries + d.exits),
  );
  const lineWidth = 520;
  const lineHeight = 150;
  const linePoints = monthDays.map((d, i) => {
    const x = monthDays.length > 1 ? (i / (monthDays.length - 1)) * lineWidth : lineWidth / 2;
    const total = d.entries + d.exits;
    const y = lineHeight - 16 - (total / maxMonthTotal) * (lineHeight - 32);
    return { x, y, total, label: d.label, entries: d.entries, exits: d.exits };
  });
  const polylinePath = linePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    linePoints.length > 0
      ? `M ${linePoints[0].x.toFixed(1)},${lineHeight} L ${linePoints
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' L ')} L ${linePoints[linePoints.length - 1].x.toFixed(1)},${lineHeight} Z`
      : '';

  const maxTopStock = Math.max(1, ...summary.topStockProducts.map((p) => p.quantity));

  return (
    <div className="space-y-6">
      {/* Store Banner Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <StoreLogoBadge logoUrl={store.logoUrl} storeName={store.name} size="lg" />
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 truncate">
              {store.name}
            </h1>
            <p className="text-sm text-slate-500 truncate">
              {store.businessType} · {formatNumber(summary.totalUnits)} unidades totales · Moneda {store.currency}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('movements')}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <span>Registrar movimiento</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('create-product')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Crear producto</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Total de productos registrados</p>
            <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatNumber(summary.totalProducts)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {formatNumber(summary.totalUnits)} unidades en existencia
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Productos disponibles</p>
            <p className="font-display text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
              {formatNumber(summary.availableProducts)}
            </p>
            <p className="text-xs text-emerald-700 mt-1">Existencias suficientes</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Productos con stock bajo</p>
            <p className="font-display text-2xl font-bold text-amber-700 mt-1 tabular-nums">
              {formatNumber(summary.lowStockProducts)}
            </p>
            <p className="text-xs text-amber-700 mt-1">Por debajo o igual al mínimo</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Productos agotados</p>
            <p className="font-display text-2xl font-bold text-red-700 mt-1 tabular-nums">
              {formatNumber(summary.outOfStockProducts)}
            </p>
            <p className="text-xs text-red-600 mt-1">Requieren reposición inmediata</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Total de categorías</p>
            <p className="font-display text-2xl font-bold text-violet-700 mt-1 tabular-nums">
              {formatNumber(summary.totalCategories)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Organización de catálogo</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Tags className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Valor total del inventario</p>
            <p className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums truncate">
              {formatCurrency(summary.totalInventoryCostValue, store.currency)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums truncate">
              Valor venta: {formatCurrency(summary.totalInventorySaleValue, store.currency)}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Charts Grid Row 1 */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* 1. Distribución por categoría */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Distribución por categoría
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Participación de productos registrados por categoría
            </p>
          </div>

          <div className="my-5 flex flex-col sm:flex-row items-center gap-6">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="20"
                />
                {summary.categoryDistribution.map((cat, idx) => {
                  const sliceLen = (cat.productCount / totalCatProducts) * circumference;
                  const dashArray = `${sliceLen} ${circumference - sliceLen}`;
                  const dashOffset = -cumulativeOffset;
                  cumulativeOffset += sliceLen;
                  const isHovered = hoveredCatIndex === idx;

                  return (
                    <circle
                      key={cat.name}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={cat.color}
                      strokeWidth={isHovered ? '24' : '20'}
                      strokeDasharray={dashArray}
                      strokeDashoffset={dashOffset}
                      className="transition-all duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredCatIndex(idx)}
                      onMouseLeave={() => setHoveredCatIndex(null)}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                  {hoveredCatIndex !== null
                    ? summary.categoryDistribution[hoveredCatIndex]?.productCount
                    : summary.totalProducts}
                </span>
                <span className="text-[11px] text-slate-500 max-w-[90px] truncate">
                  {hoveredCatIndex !== null
                    ? summary.categoryDistribution[hoveredCatIndex]?.name
                    : 'Productos'}
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2 max-h-44 overflow-y-auto pr-1">
              {summary.categoryDistribution.map((cat, idx) => (
                <div
                  key={cat.name}
                  onMouseEnter={() => setHoveredCatIndex(idx)}
                  onMouseLeave={() => setHoveredCatIndex(null)}
                  className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-md hover:bg-slate-50 cursor-default"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-slate-700 font-medium truncate">{cat.name}</span>
                  </div>
                  <span className="font-mono text-slate-600 tabular-nums shrink-0">
                    {cat.productCount} ({Math.round((cat.productCount / totalCatProducts) * 100)}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Entradas y salidas (14 días) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Entradas y salidas recientes
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa diaria de unidades ingresadas y retiradas (últimos 14 días)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                Entradas
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="w-2.5 h-2.5 rounded-xs bg-violet-600" />
                Salidas
              </span>
            </div>
          </div>

          <div className="mt-6 h-48 flex items-end justify-between gap-1.5 sm:gap-2 border-b border-slate-200 pb-2">
            {recentDays.map((day) => {
              const entryPct = Math.round((day.entries / maxDayQty) * 100);
              const exitPct = Math.round((day.exits / maxDayQty) * 100);
              return (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                  <div className="w-full flex items-end justify-center gap-0.5 h-36">
                    <div
                      title={`Entradas ${day.label}: ${day.entries}`}
                      className="w-2 sm:w-3 bg-blue-600 rounded-t-xs transition-all"
                      style={{ height: `${Math.max(day.entries > 0 ? 6 : 2, entryPct)}%` }}
                    />
                    <div
                      title={`Salidas ${day.label}: ${day.exits}`}
                      className="w-2 sm:w-3 bg-violet-600 rounded-t-xs transition-all"
                      style={{ height: `${Math.max(day.exits > 0 ? 6 : 2, exitPct)}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums hidden sm:block">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Charts Grid Row 2 */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* 3. Evolución de movimientos durante el mes */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Evolución de movimientos durante el mes
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Volumen total de unidades movilizadas en los últimos 30 días
              </p>
            </div>
          </div>

          <div className="w-full overflow-hidden">
            <svg viewBox={`0 0 ${lineWidth} ${lineHeight}`} className="w-full h-44 overflow-visible">
              <defs>
                <linearGradient id="inventaAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563EB" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <line x1="0" y1={lineHeight - 16} x2={lineWidth} y2={lineHeight - 16} stroke="#E2E8F0" strokeWidth="1" />
              <line x1="0" y1={lineHeight / 2} x2={lineWidth} y2={lineHeight / 2} stroke="#F1F5F9" strokeWidth="1" strokeDasharray="4 4" />
              {areaPath && <path d={areaPath} fill="url(#inventaAreaGrad)" />}
              {polylinePath && (
                <polyline
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylinePath}
                />
              )}
              {linePoints.map((pt, i) =>
                pt.total > 0 || i % 5 === 0 ? (
                  <g key={i}>
                    <circle cx={pt.x} cy={pt.y} r={pt.total > 0 ? 3.5 : 2} fill="#2563EB" />
                  </g>
                ) : null,
              )}
            </svg>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 tabular-nums mt-1">
              <span>{monthDays[0]?.label}</span>
              <span>{monthDays[Math.floor(monthDays.length / 2)]?.label}</span>
              <span>{monthDays[monthDays.length - 1]?.label}</span>
            </div>
          </div>
        </div>

        {/* 4. Productos con mayores existencias */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Productos con mayores existencias
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Artículos con mayor volumen disponible en inventario
            </p>
          </div>

          <div className="mt-5 space-y-3.5">
            {summary.topStockProducts.map((item) => {
              const pct = Math.round((item.quantity / maxTopStock) * 100);
              return (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 truncate">{item.name}</span>
                    <span className="font-mono text-slate-600 tabular-nums shrink-0">
                      {formatNumber(item.quantity)} {item.unit}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-violet-600 rounded-full"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Últimos movimientos */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Últimos movimientos
            </h3>
            <p className="text-xs text-slate-500">Actividad reciente registrada en tu tienda</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('movements')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap"
          >
            Ver historial completo
          </button>
        </div>

        {summary.recentMovements.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Aún no hay movimientos registrados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4 text-right">Cantidad</th>
                  <th className="py-3 px-4 text-right">Resultante</th>
                  <th className="py-3 px-4">Motivo</th>
                  <th className="py-3 px-4 text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {summary.recentMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{m.productName}</td>
                    <td className="py-3 px-4">
                      {m.type === 'entry' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          Entrada
                        </span>
                      )}
                      {m.type === 'exit' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                          <ArrowDownRight className="w-3.5 h-3.5" />
                          Salida
                        </span>
                      )}
                      {m.type === 'adjustment' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          Ajuste
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatNumber(m.quantity)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatNumber(m.resultingQuantity)}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[220px] truncate">{m.reason}</td>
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
  );
}
