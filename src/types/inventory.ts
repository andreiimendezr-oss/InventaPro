export type BusinessType =
  | 'Tienda de barrio'
  | 'Supermercado'
  | 'Restaurante'
  | 'Farmacia'
  | 'Ferretería'
  | 'Tienda de ropa'
  | 'Tecnología'
  | 'Papelería'
  | 'Distribuidora'
  | 'Bodega'
  | 'Emprendimiento'
  | 'Otro';

export const BUSINESS_TYPES: BusinessType[] = [
  'Tienda de barrio',
  'Supermercado',
  'Restaurante',
  'Farmacia',
  'Ferretería',
  'Tienda de ropa',
  'Tecnología',
  'Papelería',
  'Distribuidora',
  'Bodega',
  'Emprendimiento',
  'Otro',
];

export type CurrencyCode = 'COP' | 'USD' | 'EUR' | 'MXN' | 'PEN' | 'ARS' | 'CLP';

export const CURRENCIES: { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'COP', label: 'Peso colombiano (COP)', symbol: '$' },
  { code: 'USD', label: 'Dólar estadounidense (USD)', symbol: '$' },
  { code: 'EUR', label: 'Euro (EUR)', symbol: '€' },
  { code: 'MXN', label: 'Peso mexicano (MXN)', symbol: '$' },
  { code: 'PEN', label: 'Sol peruano (PEN)', symbol: 'S/' },
  { code: 'ARS', label: 'Peso argentino (ARS)', symbol: '$' },
  { code: 'CLP', label: 'Peso chileno (CLP)', symbol: '$' },
];

export const UNITS_OF_MEASURE = [
  'Unidad',
  'Caja',
  'Paquete',
  'Kilogramo (kg)',
  'Gramo (g)',
  'Litro (L)',
  'Mililitro (ml)',
  'Metro (m)',
  'Docena',
  'Par',
  'Botella',
  'Bolsa',
  'Otro',
];

export const CATEGORY_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#6366F1',
  '#14B8A6',
];

export interface User {
  id: number;
  fullName: string;
  email: string;
  createdAt: string;
}

export interface Store {
  id: number;
  userId: number;
  name: string;
  ownerName: string;
  businessType: BusinessType;
  description: string;
  contactEmail: string;
  phone: string;
  address: string;
  logoUrl: string;
  currency: CurrencyCode;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: number;
  storeId: number;
  name: string;
  description: string;
  color: string;
  productCount?: number;
  totalUnits?: number;
  createdAt: string;
}

export type StockStatus = 'available' | 'low' | 'out';

export interface Product {
  id: number;
  storeId: number;
  categoryId: number | null;
  categoryName?: string | null;
  categoryColor?: string | null;
  name: string;
  sku: string;
  barcode: string;
  description: string;
  brand: string;
  imageUrl: string;
  purchasePrice: number;
  salePrice: number;
  unit: string;
  quantity: number;
  minStock: number;
  maxStock: number | null;
  expirationDate: string | null;
  location: string;
  createdAt: string;
  updatedAt: string;
}

export type MovementType = 'entry' | 'exit' | 'adjustment';

export interface InventoryMovement {
  id: number;
  storeId: number;
  productId: number;
  productName: string;
  productSku?: string;
  type: MovementType;
  quantity: number;
  previousQuantity: number;
  resultingQuantity: number;
  reason: string;
  userName: string;
  createdAt: string;
}

export interface DashboardSummary {
  totalProducts: number;
  availableProducts: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  expiringSoonProducts: number;
  excessStockProducts: number;
  totalCategories: number;
  totalInventoryCostValue: number;
  totalInventorySaleValue: number;
  totalUnits: number;
  categoryDistribution: {
    name: string;
    color: string;
    productCount: number;
    totalValue: number;
    totalUnits: number;
  }[];
  monthlySeries: {
    date: string;
    label: string;
    entries: number;
    exits: number;
  }[];
  topStockProducts: {
    id: number;
    name: string;
    sku: string;
    quantity: number;
    unit: string;
  }[];
  recentMovements: InventoryMovement[];
}

export interface AiActionProposal {
  id: string;
  type: 'create_product' | 'create_category' | 'register_movement' | 'update_product';
  title: string;
  summary: string;
  details: { label: string; value: string }[];
  payload: Record<string, unknown>;
  status?: 'pending' | 'confirmed' | 'cancelled' | 'error';
  errorMessage?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  proposals?: AiActionProposal[];
  createdAt: string;
}

export type NavSection =
  | 'dashboard'
  | 'products'
  | 'create-product'
  | 'categories'
  | 'movements'
  | 'alerts'
  | 'reports'
  | 'ai'
  | 'store-settings'
  | 'account';
