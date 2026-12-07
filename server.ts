import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  requireStore,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  sha256,
  verifyCsrfOrigin,
  verifyPassword,
  parseCookies,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  db,
  logActivity,
  mapCategoryRow,
  mapMovementRow,
  mapProductRow,
  mapStoreRow,
  UPLOADS_DIR,
  type DbStoreRow,
  type DbUserRow,
} from './server/db.ts';
import { runInventoryAiChat } from './server/ai.ts';

const PORT = 3000;
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));
app.use(verifyCsrfOrigin);

// Serve uploaded store logos and product images safely
app.get('/api/uploads/:filename', (req: Request, res: Response) => {
  const filename = path.basename(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
    return res.status(400).json({ error: 'Nombre de archivo inválido.' });
  }
  const resolvedPath = path.resolve(UPLOADS_DIR, filename);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
    return res.status(403).json({ error: 'Acceso denegado.' });
  }
  if (!fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Imagen no encontrada.' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  return res.sendFile(resolvedPath);
});

// Upload base64 image (logo or product photograph)
app.post('/api/uploads', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return res.status(400).json({ error: 'Formato de imagen inválido. Usa PNG, JPG o WEBP.' });
  }

  const mime = match[1];
  const base64Data = match[3];
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
    return res.status(400).json({ error: 'La imagen debe pesar menos de 3 MB.' });
  }

  // Magic byte verification
  const isPng = buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if ((mime === 'image/png' && !isPng) || ((mime === 'image/jpeg' || mime === 'image/jpg') && !isJpg) || (mime === 'image/webp' && !isWebp)) {
    return res.status(400).json({ error: 'El archivo no corresponde a una imagen válida.' });
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);

  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    return res.status(403).json({ error: 'Ruta de destino inválida.' });
  }

  fs.writeFileSync(targetPath, buffer);
  return res.json({ url: `/api/uploads/${filename}` });
});

// ==================== AUTH ROUTES ====================

app.get('/api/auth/me', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) {
    return res.json({ user: null, store: null });
  }
  const tokenHash = sha256(token);
  const sessionRow = db
    .prepare(
      `SELECT s.expires_at, u.id, u.full_name, u.email, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as (DbUserRow & { expires_at: string }) | undefined;

  if (!sessionRow || new Date(sessionRow.expires_at).getTime() < Date.now()) {
    if (sessionRow) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    clearSessionCookie(req, res);
    return res.json({ user: null, store: null });
  }

  const storeRow = db
    .prepare('SELECT * FROM stores WHERE user_id = ?')
    .get(sessionRow.id) as DbStoreRow | undefined;

  return res.json({
    user: {
      id: sessionRow.id,
      fullName: sessionRow.full_name,
      email: sessionRow.email,
      createdAt: sessionRow.created_at,
    },
    store: storeRow ? mapStoreRow(storeRow) : null,
  });
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (fullName.length < 2) {
    return res.status(400).json({ error: 'Ingresa tu nombre completo (mínimo 2 caracteres).' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'Ya existe una cuenta registrada con este correo electrónico.' });
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)')
    .run(fullName, email, passwordHash);

  const userId = Number(info.lastInsertRowid);
  const userRow = db.prepare('SELECT id, full_name, email, created_at FROM users WHERE id = ?').get(userId) as unknown as DbUserRow;

  const { token, maxAgeSeconds } = createSession(userId, true);
  setSessionCookie(req, res, token, maxAgeSeconds, true);

  return res.status(201).json({
    user: {
      id: userRow.id,
      fullName: userRow.full_name,
      email: userRow.email,
      createdAt: userRow.created_at,
    },
    store: null,
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const rememberMe = req.body?.rememberMe !== false;

  if (!email || !password) {
    return res.status(400).json({ error: 'Ingresa tu correo electrónico y contraseña.' });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUserRow | undefined;
  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    return res.status(401).json({ error: 'Correo electrónico o contraseña incorrectos.' });
  }

  const { token, maxAgeSeconds } = createSession(userRow.id, rememberMe);
  setSessionCookie(req, res, token, maxAgeSeconds, rememberMe);

  const storeRow = db.prepare('SELECT * FROM stores WHERE user_id = ?').get(userRow.id) as DbStoreRow | undefined;

  return res.json({
    user: {
      id: userRow.id,
      fullName: userRow.full_name,
      email: userRow.email,
      createdAt: userRow.created_at,
    },
    store: storeRow ? mapStoreRow(storeRow) : null,
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().toLowerCase() : '';

  if (!email || !fullName) {
    return res.status(400).json({ error: 'Ingresa tu correo y nombre completo registrado.' });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUserRow | undefined;
  if (!userRow || userRow.full_name.trim().toLowerCase() !== fullName) {
    return res.status(404).json({
      error: 'No pudimos verificar esa combinación de correo electrónico y nombre completo.',
    });
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = sha256(code);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(userRow.id);
  db.prepare('INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES (?, ?, ?)').run(
    userRow.id,
    codeHash,
    expiresAt,
  );

  return res.json({
    ok: true,
    verificationCode: code,
    message: 'Identidad verificada. Usa el código de verificación temporal para restablecer tu contraseña.',
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (!email || !code || newPassword.length < 6) {
    return res.status(400).json({ error: 'Completa todos los campos. La contraseña debe tener mínimo 6 caracteres.' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'Las contraseñas nuevas no coinciden.' });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUserRow | undefined;
  if (!userRow) {
    return res.status(404).json({ error: 'Cuenta no encontrada.' });
  }

  const resetRow = db
    .prepare(
      'SELECT * FROM password_resets WHERE user_id = ? AND code_hash = ? AND used = 0 ORDER BY id DESC LIMIT 1',
    )
    .get(userRow.id, sha256(code)) as { id: number; expires_at: string } | undefined;

  if (!resetRow || new Date(resetRow.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Código de recuperación inválido o expirado.' });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userRow.id);
  db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);

  return res.json({ ok: true, message: 'Contraseña actualizada exitosamente. Ahora puedes iniciar sesión.' });
});

app.put('/api/auth/account', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

  if (fullName.length < 2) {
    return res.status(400).json({ error: 'El nombre completo debe tener al menos 2 caracteres.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Correo electrónico inválido.' });
  }

  const duplicate = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(email, req.user!.id);
  if (duplicate) {
    return res.status(409).json({ error: 'Este correo electrónico ya está en uso por otra cuenta.' });
  }

  db.prepare('UPDATE users SET full_name = ?, email = ? WHERE id = ?').run(fullName, email, req.user!.id);
  const updated = db
    .prepare('SELECT id, full_name, email, created_at FROM users WHERE id = ?')
    .get(req.user!.id) as unknown as DbUserRow;

  return res.json({
    user: {
      id: updated.id,
      fullName: updated.full_name,
      email: updated.email,
      createdAt: updated.created_at,
    },
  });
});

app.put('/api/auth/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

  if (!currentPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'La nueva contraseña debe tener mínimo 6 caracteres.' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'Las contraseñas nuevas no coinciden.' });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as DbUserRow;
  if (!verifyPassword(currentPassword, userRow.password_hash)) {
    return res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
  return res.json({ ok: true });
});

// ==================== STORE ROUTES ====================

app.get('/api/store', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  return res.json({ store: req.store ?? null });
});

app.post('/api/store', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (req.store) {
    return res.status(409).json({ error: 'Ya tienes una tienda configurada.' });
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const ownerName = typeof req.body?.ownerName === 'string' ? req.body.ownerName.trim() : '';
  const businessType = typeof req.body?.businessType === 'string' ? req.body.businessType.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const contactEmail = typeof req.body?.contactEmail === 'string' ? req.body.contactEmail.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  const logoUrl = typeof req.body?.logoUrl === 'string' ? req.body.logoUrl.trim() : '';
  const currency = typeof req.body?.currency === 'string' ? req.body.currency.trim() || 'COP' : 'COP';

  if (name.length < 2 || ownerName.length < 2 || !businessType) {
    return res.status(400).json({ error: 'Nombre de la tienda, propietario y tipo de negocio son obligatorios.' });
  }

  const info = db
    .prepare(
      `INSERT INTO stores (user_id, name, owner_name, business_type, description, contact_email, phone, address, logo_url, currency)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(req.user!.id, name, ownerName, businessType, description, contactEmail, phone, address, logoUrl, currency);

  const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(Number(info.lastInsertRowid)) as unknown as DbStoreRow;
  logActivity(row.id, 'STORE_CREATED', `Tienda "${name}" configurada`);
  return res.status(201).json({ store: mapStoreRow(row) });
});

app.put('/api/store', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const ownerName = typeof req.body?.ownerName === 'string' ? req.body.ownerName.trim() : '';
  const businessType = typeof req.body?.businessType === 'string' ? req.body.businessType.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const contactEmail = typeof req.body?.contactEmail === 'string' ? req.body.contactEmail.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
  const logoUrl = typeof req.body?.logoUrl === 'string' ? req.body.logoUrl.trim() : '';
  const currency = typeof req.body?.currency === 'string' ? req.body.currency.trim() || 'COP' : 'COP';

  if (name.length < 2 || ownerName.length < 2 || !businessType) {
    return res.status(400).json({ error: 'Nombre de la tienda, propietario y tipo de negocio son obligatorios.' });
  }

  db.prepare(
    `UPDATE stores
     SET name = ?, owner_name = ?, business_type = ?, description = ?, contact_email = ?, phone = ?, address = ?, logo_url = ?, currency = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
  ).run(name, ownerName, businessType, description, contactEmail, phone, address, logoUrl, currency, req.store!.id, req.user!.id);

  const row = db.prepare('SELECT * FROM stores WHERE id = ?').get(req.store!.id) as unknown as DbStoreRow;
  logActivity(row.id, 'STORE_UPDATED', `Datos de la tienda "${name}" actualizados`);
  return res.json({ store: mapStoreRow(row) });
});

// ==================== CATEGORIES ROUTES ====================

app.get('/api/categories', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT c.*,
              COUNT(p.id) AS product_count,
              COALESCE(SUM(p.quantity), 0) AS total_units
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.store_id = c.store_id
       WHERE c.store_id = ?
       GROUP BY c.id
       ORDER BY c.name ASC`,
    )
    .all(req.store!.id);

  return res.json({ categories: rows.map(mapCategoryRow) });
});

app.post('/api/categories', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const color = typeof req.body?.color === 'string' ? req.body.color.trim() || '#2563EB' : '#2563EB';

  if (name.length < 2) {
    return res.status(400).json({ error: 'El nombre de la categoría es obligatorio (mínimo 2 caracteres).' });
  }

  const duplicate = db
    .prepare('SELECT id FROM categories WHERE store_id = ? AND LOWER(name) = LOWER(?)')
    .get(req.store!.id, name);
  if (duplicate) {
    return res.status(409).json({ error: 'Ya existe una categoría con ese nombre en tu tienda.' });
  }

  const info = db
    .prepare('INSERT INTO categories (store_id, name, description, color) VALUES (?, ?, ?, ?)')
    .run(req.store!.id, name, description, color);

  const row = db
    .prepare(
      `SELECT c.*, 0 AS product_count, 0 AS total_units
       FROM categories c WHERE c.id = ?`,
    )
    .get(Number(info.lastInsertRowid));

  logActivity(req.store!.id, 'CATEGORY_CREATED', `Categoría "${name}" creada`);
  return res.status(201).json({ category: mapCategoryRow(row) });
});

app.put('/api/categories/:id', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const color = typeof req.body?.color === 'string' ? req.body.color.trim() || '#2563EB' : '#2563EB';

  if (!Number.isInteger(id) || name.length < 2) {
    return res.status(400).json({ error: 'Datos de categoría inválidos.' });
  }

  const existing = db
    .prepare('SELECT id FROM categories WHERE id = ? AND store_id = ?')
    .get(id, req.store!.id);
  if (!existing) {
    return res.status(404).json({ error: 'Categoría no encontrada.' });
  }

  const duplicate = db
    .prepare('SELECT id FROM categories WHERE store_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
    .get(req.store!.id, name, id);
  if (duplicate) {
    return res.status(409).json({ error: 'Ya existe otra categoría con ese nombre.' });
  }

  db.prepare('UPDATE categories SET name = ?, description = ?, color = ? WHERE id = ? AND store_id = ?').run(
    name,
    description,
    color,
    id,
    req.store!.id,
  );

  const row = db
    .prepare(
      `SELECT c.*,
              COUNT(p.id) AS product_count,
              COALESCE(SUM(p.quantity), 0) AS total_units
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       WHERE c.id = ?
       GROUP BY c.id`,
    )
    .get(id);

  logActivity(req.store!.id, 'CATEGORY_UPDATED', `Categoría "${name}" actualizada`);
  return res.json({ category: mapCategoryRow(row) });
});

app.delete('/api/categories/:id', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, name FROM categories WHERE id = ? AND store_id = ?')
    .get(id, req.store!.id) as { id: number; name: string } | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Categoría no encontrada.' });
  }

  db.prepare('DELETE FROM categories WHERE id = ? AND store_id = ?').run(id, req.store!.id);
  logActivity(req.store!.id, 'CATEGORY_DELETED', `Categoría "${existing.name}" eliminada`);
  return res.json({ ok: true });
});

// ==================== PRODUCTS ROUTES ====================

app.get('/api/products', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.store_id = ?
       ORDER BY p.updated_at DESC, p.id DESC`,
    )
    .all(req.store!.id);

  return res.json({ products: rows.map(mapProductRow) });
});

app.get('/api/products/:id', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ? AND p.store_id = ?`,
    )
    .get(id, req.store!.id);

  if (!row) {
    return res.status(404).json({ error: 'Producto no encontrado.' });
  }

  const movements = db
    .prepare('SELECT * FROM movements WHERE product_id = ? AND store_id = ? ORDER BY id DESC LIMIT 30')
    .all(id, req.store!.id)
    .map(mapMovementRow);

  return res.json({ product: mapProductRow(row), movements });
});

app.post('/api/products', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim().toUpperCase() : '';
  const barcode = typeof req.body?.barcode === 'string' ? req.body.barcode.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const brand = typeof req.body?.brand === 'string' ? req.body.brand.trim() : '';
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
  const unit = typeof req.body?.unit === 'string' ? req.body.unit.trim() || 'Unidad' : 'Unidad';
  const location = typeof req.body?.location === 'string' ? req.body.location.trim() : '';
  const expirationDate =
    typeof req.body?.expirationDate === 'string' && req.body.expirationDate.trim()
      ? req.body.expirationDate.trim()
      : null;

  const purchasePrice = Number(req.body?.purchasePrice ?? 0);
  const salePrice = Number(req.body?.salePrice ?? 0);
  const quantity = Math.floor(Number(req.body?.quantity ?? 0));
  const minStock = Math.max(0, Math.floor(Number(req.body?.minStock ?? 5)));
  const maxStockRaw = req.body?.maxStock;
  const maxStock =
    maxStockRaw !== null && maxStockRaw !== undefined && maxStockRaw !== ''
      ? Math.max(0, Math.floor(Number(maxStockRaw)))
      : null;

  if (!name) {
    return res.status(400).json({ error: 'El nombre del producto es obligatorio.' });
  }
  if (!sku) {
    return res.status(400).json({ error: 'El código SKU es obligatorio.' });
  }
  if (Number.isNaN(purchasePrice) || purchasePrice < 0) {
    return res.status(400).json({ error: 'El precio de compra no puede ser negativo.' });
  }
  if (Number.isNaN(salePrice) || salePrice < 0) {
    return res.status(400).json({ error: 'El precio de venta no puede ser negativo.' });
  }
  if (Number.isNaN(quantity) || quantity < 0) {
    return res.status(400).json({ error: 'La cantidad inicial debe ser igual o superior a cero.' });
  }

  const existingSku = db
    .prepare('SELECT id FROM products WHERE store_id = ? AND UPPER(sku) = UPPER(?)')
    .get(req.store!.id, sku);
  if (existingSku) {
    return res.status(409).json({ error: `El código SKU "${sku}" ya está registrado en tu tienda.` });
  }

  let categoryId: number | null =
    req.body?.categoryId !== null && req.body?.categoryId !== undefined && req.body?.categoryId !== ''
      ? Number(req.body.categoryId)
      : null;

  // Support optional categoryName (e.g. from AI assistant)
  if (!categoryId && typeof req.body?.categoryName === 'string' && req.body.categoryName.trim()) {
    const catName = req.body.categoryName.trim();
    const foundCat = db
      .prepare('SELECT id FROM categories WHERE store_id = ? AND LOWER(name) = LOWER(?)')
      .get(req.store!.id, catName) as { id: number } | undefined;
    if (foundCat) {
      categoryId = foundCat.id;
    } else {
      const catInfo = db
        .prepare('INSERT INTO categories (store_id, name, description, color) VALUES (?, ?, ?, ?)')
        .run(req.store!.id, catName, '', '#2563EB');
      categoryId = Number(catInfo.lastInsertRowid);
    }
  }

  if (categoryId !== null) {
    const catExists = db
      .prepare('SELECT id FROM categories WHERE id = ? AND store_id = ?')
      .get(categoryId, req.store!.id);
    if (!catExists) {
      return res.status(400).json({ error: 'La categoría seleccionada no pertenece a tu tienda.' });
    }
  }

  let createdProductId = 0;
  db.exec('BEGIN');
  try {
    const info = db
      .prepare(
        `INSERT INTO products
         (store_id, category_id, name, sku, barcode, description, brand, image_url, purchase_price, sale_price, unit, quantity, min_stock, max_stock, expiration_date, location)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        req.store!.id,
        categoryId,
        name,
        sku,
        barcode,
        description,
        brand,
        imageUrl,
        purchasePrice,
        salePrice,
        unit,
        quantity,
        minStock,
        maxStock,
        expirationDate,
        location,
      );

    createdProductId = Number(info.lastInsertRowid);

    if (quantity > 0) {
      db.prepare(
        `INSERT INTO movements (store_id, product_id, product_name, product_sku, type, quantity, previous_quantity, resulting_quantity, reason, user_name)
         VALUES (?, ?, ?, ?, 'entry', ?, 0, ?, ?, ?)`,
      ).run(
        req.store!.id,
        createdProductId,
        name,
        sku,
        quantity,
        quantity,
        'Inventario inicial al crear producto',
        req.user!.fullName,
      );
    }

    logActivity(req.store!.id, 'PRODUCT_CREATED', `Producto "${name}" (${sku}) registrado con ${quantity} ${unit}`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const row = db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
    )
    .get(createdProductId);

  return res.status(201).json({ product: mapProductRow(row) });
});

app.put('/api/products/:id', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existingRow = db
    .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
    .get(id, req.store!.id);

  if (!existingRow) {
    return res.status(404).json({ error: 'Producto no encontrado.' });
  }
  const existing = mapProductRow(existingRow);

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : existing.name;
  const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim().toUpperCase() : existing.sku;
  const barcode = req.body?.barcode !== undefined ? String(req.body.barcode).trim() : existing.barcode;
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : existing.description;
  const brand = req.body?.brand !== undefined ? String(req.body.brand).trim() : existing.brand;
  const imageUrl = req.body?.imageUrl !== undefined ? String(req.body.imageUrl).trim() : existing.imageUrl;
  const unit = req.body?.unit !== undefined ? String(req.body.unit).trim() || 'Unidad' : existing.unit;
  const location = req.body?.location !== undefined ? String(req.body.location).trim() : existing.location;
  const expirationDate =
    req.body?.expirationDate !== undefined
      ? typeof req.body.expirationDate === 'string' && req.body.expirationDate.trim()
        ? req.body.expirationDate.trim()
        : null
      : existing.expirationDate;

  const purchasePrice =
    req.body?.purchasePrice !== undefined ? Number(req.body.purchasePrice) : existing.purchasePrice;
  const salePrice = req.body?.salePrice !== undefined ? Number(req.body.salePrice) : existing.salePrice;
  const minStock =
    req.body?.minStock !== undefined ? Math.max(0, Math.floor(Number(req.body.minStock))) : existing.minStock;
  const maxStock =
    req.body?.maxStock !== undefined
      ? req.body.maxStock !== null && req.body.maxStock !== ''
        ? Math.max(0, Math.floor(Number(req.body.maxStock)))
        : null
      : existing.maxStock;

  if (!name || !sku) {
    return res.status(400).json({ error: 'Nombre y código SKU son obligatorios.' });
  }
  if (Number.isNaN(purchasePrice) || purchasePrice < 0 || Number.isNaN(salePrice) || salePrice < 0) {
    return res.status(400).json({ error: 'Los precios no pueden ser negativos.' });
  }

  const duplicateSku = db
    .prepare('SELECT id FROM products WHERE store_id = ? AND UPPER(sku) = UPPER(?) AND id != ?')
    .get(req.store!.id, sku, id);
  if (duplicateSku) {
    return res.status(409).json({ error: `El código SKU "${sku}" ya pertenece a otro producto.` });
  }

  let categoryId = existing.categoryId;
  if (req.body?.categoryId !== undefined) {
    categoryId =
      req.body.categoryId !== null && req.body.categoryId !== '' ? Number(req.body.categoryId) : null;
    if (categoryId !== null) {
      const catExists = db
        .prepare('SELECT id FROM categories WHERE id = ? AND store_id = ?')
        .get(categoryId, req.store!.id);
      if (!catExists) {
        return res.status(400).json({ error: 'Categoría inválida.' });
      }
    }
  }

  db.prepare(
    `UPDATE products
     SET category_id = ?, name = ?, sku = ?, barcode = ?, description = ?, brand = ?, image_url = ?,
         purchase_price = ?, sale_price = ?, unit = ?, min_stock = ?, max_stock = ?, expiration_date = ?,
         location = ?, updated_at = datetime('now')
     WHERE id = ? AND store_id = ?`,
  ).run(
    categoryId,
    name,
    sku,
    barcode,
    description,
    brand,
    imageUrl,
    purchasePrice,
    salePrice,
    unit,
    minStock,
    maxStock,
    expirationDate,
    location,
    id,
    req.store!.id,
  );

  logActivity(req.store!.id, 'PRODUCT_UPDATED', `Producto "${name}" (${sku}) actualizado`);

  const updatedRow = db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
    )
    .get(id);

  return res.json({ product: mapProductRow(updatedRow) });
});

app.delete('/api/products/:id', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, name, sku FROM products WHERE id = ? AND store_id = ?')
    .get(id, req.store!.id) as { id: number; name: string; sku: string } | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Producto no encontrado.' });
  }

  db.prepare('DELETE FROM products WHERE id = ? AND store_id = ?').run(id, req.store!.id);
  logActivity(req.store!.id, 'PRODUCT_DELETED', `Producto "${existing.name}" (${existing.sku}) eliminado`);
  return res.json({ ok: true });
});

// ==================== MOVEMENTS ROUTES ====================

app.get('/api/movements', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM movements WHERE store_id = ? ORDER BY id DESC LIMIT 500')
    .all(req.store!.id);
  return res.json({ movements: rows.map(mapMovementRow) });
});

app.post('/api/movements', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const productId = Number(req.body?.productId);
  const type = typeof req.body?.type === 'string' ? req.body.type : '';
  const rawQuantity = Math.floor(Number(req.body?.quantity));
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (!Number.isInteger(productId) || !['entry', 'exit', 'adjustment'].includes(type)) {
    return res.status(400).json({ error: 'Datos de movimiento inválidos.' });
  }
  if (Number.isNaN(rawQuantity) || (type !== 'adjustment' && rawQuantity <= 0) || (type === 'adjustment' && rawQuantity < 0)) {
    return res.status(400).json({ error: 'La cantidad debe ser un número válido.' });
  }

  let movementRow: any;
  let updatedProductRow: any;

  db.exec('BEGIN');
  try {
    const productRow = db
      .prepare('SELECT * FROM products WHERE id = ? AND store_id = ?')
      .get(productId, req.store!.id);

    if (!productRow) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Producto no encontrado.' });
    }

    const product = mapProductRow(productRow);
    const prevQty = product.quantity;
    let resultingQty = prevQty;
    let recordedQty = rawQuantity;

    if (type === 'entry') {
      resultingQty = prevQty + rawQuantity;
    } else if (type === 'exit') {
      if (rawQuantity > prevQty) {
        db.exec('ROLLBACK');
        return res.status(400).json({
          error: `No puedes registrar una salida de ${rawQuantity} ${product.unit}. Existencias disponibles: ${prevQty}.`,
        });
      }
      resultingQty = prevQty - rawQuantity;
    } else if (type === 'adjustment') {
      resultingQty = rawQuantity;
      recordedQty = Math.abs(resultingQty - prevQty);
    }

    db.prepare("UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND store_id = ?").run(
      resultingQty,
      product.id,
      req.store!.id,
    );

    const movInfo = db
      .prepare(
        `INSERT INTO movements
         (store_id, product_id, product_name, product_sku, type, quantity, previous_quantity, resulting_quantity, reason, user_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        req.store!.id,
        product.id,
        product.name,
        product.sku,
        type,
        recordedQty,
        prevQty,
        resultingQty,
        reason || (type === 'entry' ? 'Entrada de inventario' : type === 'exit' ? 'Salida de inventario' : 'Ajuste de inventario'),
        req.user!.fullName,
      );

    movementRow = db.prepare('SELECT * FROM movements WHERE id = ?').get(Number(movInfo.lastInsertRowid));
    updatedProductRow = db
      .prepare(
        `SELECT p.*, c.name AS category_name, c.color AS category_color
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.id = ?`,
      )
      .get(product.id);

    logActivity(
      req.store!.id,
      'MOVEMENT_RECORDED',
      `${type.toUpperCase()} en "${product.name}": ${prevQty} -> ${resultingQty}`,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return res.status(201).json({
    movement: mapMovementRow(movementRow),
    product: mapProductRow(updatedProductRow),
  });
});

// ==================== DASHBOARD & REPORTS ROUTES ====================

app.get('/api/dashboard', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const storeId = req.store!.id;
  const products = db
    .prepare(
      `SELECT p.*, c.name AS category_name, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.store_id = ?`,
    )
    .all(storeId)
    .map(mapProductRow);

  const categories = db
    .prepare('SELECT * FROM categories WHERE store_id = ? ORDER BY name ASC')
    .all(storeId)
    .map(mapCategoryRow);

  const recentMovements = db
    .prepare('SELECT * FROM movements WHERE store_id = ? ORDER BY id DESC LIMIT 8')
    .all(storeId)
    .map(mapMovementRow);

  const allMonthlyMovements = db
    .prepare(
      `SELECT type, quantity, substr(created_at, 1, 10) AS day
       FROM movements
       WHERE store_id = ? AND created_at >= datetime('now', '-29 days')`,
    )
    .all(storeId) as { type: string; quantity: number; day: string }[];

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let availableProducts = 0;
  let lowStockProducts = 0;
  let outOfStockProducts = 0;
  let expiringSoonProducts = 0;
  let excessStockProducts = 0;
  let totalInventoryCostValue = 0;
  let totalInventorySaleValue = 0;
  let totalUnits = 0;

  for (const p of products) {
    totalUnits += p.quantity;
    totalInventoryCostValue += p.purchasePrice * p.quantity;
    totalInventorySaleValue += p.salePrice * p.quantity;

    if (p.quantity <= 0) {
      outOfStockProducts++;
    } else if (p.quantity <= p.minStock) {
      lowStockProducts++;
    } else {
      availableProducts++;
    }

    if (p.expirationDate) {
      const exp = new Date(p.expirationDate + 'T00:00:00');
      const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays <= 30) expiringSoonProducts++;
    }

    if (
      (p.maxStock !== null && p.maxStock > 0 && p.quantity > p.maxStock) ||
      (p.maxStock === null && p.minStock > 0 && p.quantity >= p.minStock * 5)
    ) {
      excessStockProducts++;
    }
  }

  // Category distribution
  const catMap = new Map<string, { name: string; color: string; productCount: number; totalValue: number; totalUnits: number }>();
  for (const c of categories) {
    catMap.set(String(c.id), {
      name: c.name,
      color: c.color,
      productCount: 0,
      totalValue: 0,
      totalUnits: 0,
    });
  }

  for (const p of products) {
    const key = p.categoryId !== null ? String(p.categoryId) : 'uncategorized';
    if (!catMap.has(key)) {
      catMap.set(key, {
        name: p.categoryName ?? 'Sin categoría',
        color: p.categoryColor ?? '#94A3B8',
        productCount: 0,
        totalValue: 0,
        totalUnits: 0,
      });
    }
    const bucket = catMap.get(key)!;
    bucket.productCount += 1;
    bucket.totalUnits += p.quantity;
    bucket.totalValue += p.purchasePrice * p.quantity;
  }

  const categoryDistribution = Array.from(catMap.values()).filter((c) => c.productCount > 0);

  // Build 14-day / 30-day series
  const dayBuckets = new Map<string, { entries: number; exits: number }>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    dayBuckets.set(iso, { entries: 0, exits: 0 });
  }

  for (const m of allMonthlyMovements) {
    const bucket = dayBuckets.get(m.day);
    if (!bucket) continue;
    if (m.type === 'entry') bucket.entries += m.quantity;
    if (m.type === 'exit') bucket.exits += m.quantity;
  }

  const monthlySeries = Array.from(dayBuckets.entries()).map(([date, vals]) => ({
    date,
    label: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
    entries: vals.entries,
    exits: vals.exits,
  }));

  const topStockProducts = [...products]
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 6)
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      quantity: p.quantity,
      unit: p.unit,
    }));

  return res.json({
    summary: {
      totalProducts: products.length,
      availableProducts,
      lowStockProducts,
      outOfStockProducts,
      expiringSoonProducts,
      excessStockProducts,
      totalCategories: categories.length,
      totalInventoryCostValue,
      totalInventorySaleValue,
      totalUnits,
      categoryDistribution,
      monthlySeries,
      topStockProducts,
      recentMovements,
    },
  });
});

app.get('/api/reports', requireAuth, requireStore, (req: AuthenticatedRequest, res: Response) => {
  const storeId = req.store!.id;
  const startDate = typeof req.query?.startDate === 'string' && req.query.startDate ? req.query.startDate : null;
  const endDate = typeof req.query?.endDate === 'string' && req.query.endDate ? req.query.endDate : null;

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

  let movementsSql = 'SELECT * FROM movements WHERE store_id = ?';
  const params: (string | number)[] = [storeId];

  if (startDate) {
    movementsSql += ' AND substr(created_at, 1, 10) >= ?';
    params.push(startDate);
  }
  if (endDate) {
    movementsSql += ' AND substr(created_at, 1, 10) <= ?';
    params.push(endDate);
  }
  movementsSql += ' ORDER BY id DESC';

  const movements = db.prepare(movementsSql).all(...params).map(mapMovementRow);

  const productMovementAgg = new Map<number, { productName: string; productSku: string; entries: number; exits: number; totalMoved: number }>();
  let totalEntries = 0;
  let totalExits = 0;

  for (const m of movements) {
    if (m.type === 'entry') totalEntries += m.quantity;
    if (m.type === 'exit') totalExits += m.quantity;

    if (!productMovementAgg.has(m.productId)) {
      productMovementAgg.set(m.productId, {
        productName: m.productName,
        productSku: m.productSku ?? '',
        entries: 0,
        exits: 0,
        totalMoved: 0,
      });
    }
    const item = productMovementAgg.get(m.productId)!;
    if (m.type === 'entry') item.entries += m.quantity;
    if (m.type === 'exit') item.exits += m.quantity;
    item.totalMoved += m.quantity;
  }

  const topMovingProducts = Array.from(productMovementAgg.values())
    .sort((a, b) => b.totalMoved - a.totalMoved)
    .slice(0, 10);

  return res.json({
    products,
    movements,
    topMovingProducts,
    totals: {
      totalEntries,
      totalExits,
      movementCount: movements.length,
    },
  });
});

// ==================== AI ASSISTANT ROUTE ====================

app.post('/api/ai/chat', requireAuth, requireStore, async (req: AuthenticatedRequest, res: Response) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const history = Array.isArray(req.body?.history)
    ? req.body.history.filter(
        (m: any) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string',
      )
    : [];

  if (!message) {
    return res.status(400).json({ error: 'Escribe un mensaje para InventaPro AI.' });
  }

  const storeRow = db.prepare('SELECT * FROM stores WHERE id = ?').get(req.store!.id) as unknown as DbStoreRow;

  try {
    const result = await runInventoryAiChat(storeRow, req.user!.fullName, history, message);
    return res.json(result);
  } catch (err: any) {
    console.error('Error en InventaPro AI:', err);
    const status = err?.status || 500;
    const rawMsg = String(err?.message || '');
    if (rawMsg.includes('API_KEY') || rawMsg.includes('GEMINI_API_KEY') || status === 403) {
      return res.status(503).json({
        error: 'El servicio de inteligencia artificial requiere configurar una clave válida en Settings > Secrets.',
      });
    }
    return res.status(500).json({
      error: 'No se pudo procesar tu consulta en InventaPro AI. Intenta nuevamente.',
    });
  }
});

// ==================== START SERVER & VITE ====================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InventaPro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start InventaPro server:', err);
  process.exit(1);
});
