import type { CurrencyCode, Product, StockStatus } from '../types/inventory.ts';

export function formatCurrency(amount: number, currency: CurrencyCode = 'COP'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const fractionDigits = currency === 'COP' || currency === 'CLP' ? 0 : 2;
  const formattedNumber = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);

  const symbolMap: Record<CurrencyCode, string> = {
    COP: '$',
    USD: '$',
    EUR: '€',
    MXN: '$',
    PEN: 'S/',
    ARS: '$',
    CLP: '$',
  };

  return `${symbolMap[currency] ?? '$'}${formattedNumber} ${currency}`;
}

export function formatNumber(amount: number): string {
  return new Intl.NumberFormat('es-CO').format(Number.isFinite(amount) ? amount : 0);
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const datePart = iso.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return iso;
}

export function getProductStockStatus(product: Pick<Product, 'quantity' | 'minStock'>): StockStatus {
  if (product.quantity <= 0) return 'out';
  if (product.quantity <= product.minStock) return 'low';
  return 'available';
}

export function getDaysUntilExpiration(expirationDate: string | null): number | null {
  if (!expirationDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expirationDate + 'T00:00:00');
  if (Number.isNaN(exp.getTime())) return null;
  return Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function isExpiringSoon(product: Pick<Product, 'expirationDate'>, thresholdDays = 30): boolean {
  const days = getDaysUntilExpiration(product.expirationDate);
  return days !== null && days <= thresholdDays;
}

export function isExcessStock(product: Pick<Product, 'quantity' | 'minStock' | 'maxStock'>): boolean {
  if (product.quantity <= 0) return false;
  if (product.maxStock !== null && product.maxStock > 0) {
    return product.quantity > product.maxStock;
  }
  return product.minStock > 0 && product.quantity >= product.minStock * 5;
}
