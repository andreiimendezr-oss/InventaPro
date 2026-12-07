import { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, Calendar, TrendingUp } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { InventoryMovement, Product, Store } from '../types/inventory.ts';
import { apiRequest } from '../utils/api.ts';
import { formatCurrency, formatDateTime, formatNumber, getProductStockStatus } from '../utils/format.ts';

interface ReportsViewProps {
  store: Store;
}

interface ReportResponse {
  products: Product[];
  movements: InventoryMovement[];
  topMovingProducts: {
    productName: string;
    productSku: string;
    entries: number;
    exits: number;
    totalMoved: number;
  }[];
  totals: {
    totalEntries: number;
    totalExits: number;
    movementCount: number;
  };
}

type PeriodPreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

function computeDates(preset: PeriodPreset): { start: string; end: string } {
  const now = new Date();
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  const end = toIso(now);

  if (preset === 'today') return { start: end, end };
  if (preset === '7d') return { start: toIso(new Date(Date.now() - 6 * 86400000)), end };
  if (preset === '30d') return { start: toIso(new Date(Date.now() - 29 * 86400000)), end };
  if (preset === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: toIso(first), end };
  }
  return { start: '', end: '' };
}

export function ReportsView({ store }: ReportsViewProps) {
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const [startDate, setStartDate] = useState(() => computeDates('30d').start);
  const [endDate, setEndDate] = useState(() => computeDates('30d').end);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = async (s: string, e: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (s) params.set('startDate', s);
      if (e) params.set('endDate', e);
      const data = await apiRequest<ReportResponse>(`/api/reports?${params.toString()}`);
      setReport(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport(startDate, endDate);
  }, [startDate, endDate]);

  const handlePresetChange = (next: PeriodPreset) => {
    setPreset(next);
    if (next !== 'custom') {
      const { start, end } = computeDates(next);
      setStartDate(start);
      setEndDate(end);
    }
  };

  const products = report?.products ?? [];
  const availableCount = products.filter((p) => getProductStockStatus(p) === 'available').length;
  const lowCount = products.filter((p) => getProductStockStatus(p) === 'low').length;
  const outCount = products.filter((p) => getProductStockStatus(p) === 'out').length;
  const totalCostValue = products.reduce((acc, p) => acc + p.purchasePrice * p.quantity, 0);
  const totalSaleValue = products.reduce((acc, p) => acc + p.salePrice * p.quantity, 0);

  const exportPdf = () => {
    if (!report) return;
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.setTextColor(11, 20, 55);
    doc.text(`Reporte de Inventario — ${store.name}`, 14, 18);

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    const periodText =
      startDate || endDate
        ? `Periodo: ${startDate || 'Inicio'} a ${endDate || 'Hoy'}`
        : 'Periodo: Historial completo';
    doc.text(`${store.businessType} · ${periodText} · Generado: ${new Date().toLocaleString('es-CO')}`, 14, 25);

    autoTable(doc, {
      startY: 32,
      head: [['Indicador', 'Valor']],
      body: [
        ['Productos registrados', String(products.length)],
        ['Productos disponibles', String(availableCount)],
        ['Productos con stock bajo', String(lowCount)],
        ['Productos agotados', String(outCount)],
        ['Entradas en el periodo', `${report.totals.totalEntries} unidades`],
        ['Salidas en el periodo', `${report.totals.totalExits} unidades`],
        ['Valor total del inventario (costo)', formatCurrency(totalCostValue, store.currency)],
        ['Valor potencial de venta', formatCurrency(totalSaleValue, store.currency)],
      ],
      headStyles: { fillColor: [11, 20, 55] },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 10,
      head: [['SKU', 'Producto', 'Categoría', 'Stock', 'Compra', 'Venta', 'Estado']],
      body: products.map((p) => {
        const st = getProductStockStatus(p);
        return [
          p.sku,
          p.name,
          p.categoryName || 'Sin categoría',
          `${p.quantity} ${p.unit}`,
          formatCurrency(p.purchasePrice, store.currency),
          formatCurrency(p.salePrice, store.currency),
          st === 'out' ? 'Agotado' : st === 'low' ? 'Stock bajo' : 'Disponible',
        ];
      }),
      headStyles: { fillColor: [37, 99, 235] },
      styles: { fontSize: 8 },
    });

    if (report.movements.length > 0) {
      doc.addPage();
      doc.setFontSize(14);
      doc.setTextColor(11, 20, 55);
      doc.text('Historial de movimientos del periodo', 14, 18);

      autoTable(doc, {
        startY: 24,
        head: [['Producto', 'Tipo', 'Cantidad', 'Anterior -> Final', 'Motivo', 'Fecha']],
        body: report.movements.map((m) => [
          m.productName,
          m.type === 'entry' ? 'Entrada' : m.type === 'exit' ? 'Salida' : 'Ajuste',
          String(m.quantity),
          `${m.previousQuantity} -> ${m.resultingQuantity}`,
          m.reason,
          formatDateTime(m.createdAt),
        ]),
        headStyles: { fillColor: [109, 40, 217] },
        styles: { fontSize: 8 },
      });
    }

    doc.save(`InventaPro_Reporte_${store.name.replace(/\s+/g, '_')}.pdf`);
  };

  const exportExcel = () => {
    if (!report) return;
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      { Indicador: 'Tienda', Valor: store.name },
      { Indicador: 'Tipo de negocio', Valor: store.businessType },
      { Indicador: 'Moneda', Valor: store.currency },
      { Indicador: 'Productos registrados', Valor: products.length },
      { Indicador: 'Productos disponibles', Valor: availableCount },
      { Indicador: 'Productos con stock bajo', Valor: lowCount },
      { Indicador: 'Productos agotados', Valor: outCount },
      { Indicador: 'Entradas del periodo', Valor: report.totals.totalEntries },
      { Indicador: 'Salidas del periodo', Valor: report.totals.totalExits },
      { Indicador: 'Valor total (costo)', Valor: totalCostValue },
      { Indicador: 'Valor potencial (venta)', Valor: totalSaleValue },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Resumen');

    const productRows = products.map((p) => ({
      SKU: p.sku,
      Nombre: p.name,
      Marca: p.brand,
      Categoria: p.categoryName || 'Sin categoría',
      Cantidad: p.quantity,
      Unidad: p.unit,
      StockMinimo: p.minStock,
      PrecioCompra: p.purchasePrice,
      PrecioVenta: p.salePrice,
      ValorInvertido: p.purchasePrice * p.quantity,
      Ubicacion: p.location,
      Vencimiento: p.expirationDate || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(productRows), 'Productos');

    const movementRows = report.movements.map((m) => ({
      Producto: m.productName,
      SKU: m.productSku || '',
      Tipo: m.type === 'entry' ? 'Entrada' : m.type === 'exit' ? 'Salida' : 'Ajuste',
      Cantidad: m.quantity,
      CantidadAnterior: m.previousQuantity,
      CantidadResultante: m.resultingQuantity,
      Motivo: m.reason,
      Responsable: m.userName,
      Fecha: formatDateTime(m.createdAt),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(movementRows), 'Movimientos');

    XLSX.writeFile(wb, `InventaPro_Reporte_${store.name.replace(/\s+/g, '_')}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Reportes y estadísticas</h1>
          <p className="text-sm text-slate-500">
            Genera informes del inventario y movimientos de {store.name} y expórtalos a PDF o Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={exportPdf}
            disabled={loading || !report}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Exportar PDF</span>
          </button>
          <button
            type="button"
            onClick={exportExcel}
            disabled={loading || !report}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      {/* Period Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit">
          {(
            [
              { id: 'today', label: 'Hoy' },
              { id: '7d', label: '7 días' },
              { id: '30d', label: '30 días' },
              { id: 'month', label: 'Este mes' },
              { id: 'all', label: 'Todo' },
              { id: 'custom', label: 'Personalizado' },
            ] as { id: PeriodPreset; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handlePresetChange(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                preset === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Calendar className="w-4 h-4 text-slate-400" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setPreset('custom');
              setStartDate(e.target.value);
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
          <span className="text-slate-400">a</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPreset('custom');
              setEndDate(e.target.value);
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Report Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Valor total invertido</p>
          <p className="font-display text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {formatCurrency(totalCostValue, store.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatNumber(products.length)} productos
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Valor potencial de venta</p>
          <p className="font-display text-xl font-bold text-blue-700 mt-1 tabular-nums">
            {formatCurrency(totalSaleValue, store.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {availableCount} disponibles · {lowCount} bajo · {outCount} agotado
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Entradas en el periodo</p>
          <p className="font-display text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            +{formatNumber(report?.totals.totalEntries ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Unidades ingresadas</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Salidas en el periodo</p>
          <p className="font-display text-xl font-bold text-violet-700 mt-1 tabular-nums">
            -{formatNumber(report?.totals.totalExits ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Unidades retiradas</p>
        </div>
      </div>

      {/* Top Moving Products */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-600" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            Productos con mayor movimiento en el periodo
          </h2>
        </div>

        {!report || report.topMovingProducts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No hubo movimientos registrados en el periodo seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4 text-right">Entradas</th>
                  <th className="py-3 px-4 text-right">Salidas</th>
                  <th className="py-3 px-4 text-right">Total movilizado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {report.topMovingProducts.map((item) => (
                  <tr key={`${item.productSku}-${item.productName}`}>
                    <td className="py-3 px-4 font-medium text-slate-900">{item.productName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500">{item.productSku}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      +{formatNumber(item.entries)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                      -{formatNumber(item.exits)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatNumber(item.totalMoved)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Period Movements Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Detalle de movimientos ({report?.movements.length ?? 0})
          </h2>
        </div>

        {!report || report.movements.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No se registraron movimientos en este rango de fechas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4 text-right">Cantidad</th>
                  <th className="py-3 px-4 text-right">Anterior → Final</th>
                  <th className="py-3 px-4">Motivo</th>
                  <th className="py-3 px-4 text-right">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {report.movements.slice(0, 50).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{m.productName}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold">
                      {m.type === 'entry' ? 'Entrada' : m.type === 'exit' ? 'Salida' : 'Ajuste'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.quantity}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                      {m.previousQuantity} → {m.resultingQuantity}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-[220px] truncate">{m.reason}</td>
                    <td className="py-2.5 px-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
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
