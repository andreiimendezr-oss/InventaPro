import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'inventapro.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    remember_me INTEGER NOT NULL DEFAULT 1,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    business_type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    logo_url TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'COP',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#2563EB',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(store_id, name)
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    barcode TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    brand TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    purchase_price REAL NOT NULL DEFAULT 0,
    sale_price REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'Unidad',
    quantity INTEGER NOT NULL DEFAULT 0,
    min_stock INTEGER NOT NULL DEFAULT 5,
    max_stock INTEGER,
    expiration_date TEXT,
    location TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(store_id, sku)
  );

  CREATE TABLE IF NOT EXISTS movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    product_name TEXT NOT NULL,
    product_sku TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL CHECK(type IN ('entry', 'exit', 'adjustment')),
    quantity INTEGER NOT NULL,
    previous_quantity INTEGER NOT NULL,
    resulting_quantity INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    user_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_categories_store ON categories(store_id);
  CREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id);
  CREATE INDEX IF NOT EXISTS idx_movements_store_date ON movements(store_id, created_at);
`);

export interface DbUserRow {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface DbStoreRow {
  id: number;
  user_id: number;
  name: string;
  owner_name: string;
  business_type: string;
  description: string;
  contact_email: string;
  phone: string;
  address: string;
  logo_url: string;
  currency: string;
  created_at: string;
  updated_at: string;
}

export function mapStoreRow(row: DbStoreRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    ownerName: row.owner_name,
    businessType: row.business_type,
    description: row.description,
    contactEmail: row.contact_email,
    phone: row.phone,
    address: row.address,
    logoUrl: row.logo_url,
    currency: row.currency,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCategoryRow(row: any) {
  return {
    id: Number(row.id),
    storeId: Number(row.store_id),
    name: String(row.name),
    description: String(row.description ?? ''),
    color: String(row.color ?? '#2563EB'),
    productCount: row.product_count !== undefined ? Number(row.product_count) : undefined,
    totalUnits: row.total_units !== undefined ? Number(row.total_units) : undefined,
    createdAt: String(row.created_at),
  };
}

export function mapProductRow(row: any) {
  return {
    id: Number(row.id),
    storeId: Number(row.store_id),
    categoryId: row.category_id !== null && row.category_id !== undefined ? Number(row.category_id) : null,
    categoryName: row.category_name ?? null,
    categoryColor: row.category_color ?? null,
    name: String(row.name),
    sku: String(row.sku),
    barcode: String(row.barcode ?? ''),
    description: String(row.description ?? ''),
    brand: String(row.brand ?? ''),
    imageUrl: String(row.image_url ?? ''),
    purchasePrice: Number(row.purchase_price),
    salePrice: Number(row.sale_price),
    unit: String(row.unit ?? 'Unidad'),
    quantity: Number(row.quantity),
    minStock: Number(row.min_stock),
    maxStock: row.max_stock !== null && row.max_stock !== undefined ? Number(row.max_stock) : null,
    expirationDate: row.expiration_date ?? null,
    location: String(row.location ?? ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapMovementRow(row: any) {
  return {
    id: Number(row.id),
    storeId: Number(row.store_id),
    productId: Number(row.product_id),
    productName: String(row.product_name),
    productSku: String(row.product_sku ?? ''),
    type: row.type as 'entry' | 'exit' | 'adjustment',
    quantity: Number(row.quantity),
    previousQuantity: Number(row.previous_quantity),
    resultingQuantity: Number(row.resulting_quantity),
    reason: String(row.reason ?? ''),
    userName: String(row.user_name ?? ''),
    createdAt: String(row.created_at),
  };
}

export function logActivity(storeId: number, action: string, details: string) {
  db.prepare('INSERT INTO activity_logs (store_id, action, details) VALUES (?, ?, ?)').run(
    storeId,
    action,
    details,
  );
}
