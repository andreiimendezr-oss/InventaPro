import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, type DbStoreRow, type DbUserRow, mapStoreRow } from './db.ts';

export const SESSION_COOKIE_NAME = 'inventapro_session';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    fullName: string;
    email: string;
    createdAt: string;
  };
  store?: ReturnType<typeof mapStoreRow> | null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function createSession(userId: number, rememberMe: boolean): { token: string; maxAgeSeconds: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(token);
  const maxAgeSeconds = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000).toISOString();

  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, remember_me, expires_at) VALUES (?, ?, ?, ?)',
  ).run(tokenHash, userId, rememberMe ? 1 : 0, expiresAt);

  return { token, maxAgeSeconds };
}

export function setSessionCookie(req: Request, res: Response, token: string, maxAgeSeconds: number, rememberMe: boolean) {
  const isSecureContext =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    req.hostname === 'localhost' ||
    req.hostname === '127.0.0.1';

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
  ];

  if (rememberMe) {
    parts.push(`Max-Age=${maxAgeSeconds}`);
  }

  if (isSecureContext) {
    parts.push('SameSite=None');
    parts.push('Secure');
    parts.push('Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response) {
  const isSecureContext =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    req.hostname === 'localhost' ||
    req.hostname === '127.0.0.1';

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];

  if (isSecureContext) {
    parts.push('SameSite=None');
    parts.push('Secure');
    parts.push('Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const xRequestedWith = req.headers['x-requested-with'];
  if (xRequestedWith === 'InventaPro') {
    return next();
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        return next();
      }
    } catch {
      return res.status(403).json({ error: 'Origen de solicitud inválido.' });
    }
  }

  return res.status(403).json({ error: 'Verificación de seguridad de origen fallida.' });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];

  if (!token) {
    return res.status(401).json({ error: 'Sesión no iniciada.' });
  }

  const tokenHash = sha256(token);
  const sessionRow = db
    .prepare(
      `SELECT s.user_id, s.expires_at, u.id, u.full_name, u.email, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as (DbUserRow & { user_id: number; expires_at: string }) | undefined;

  if (!sessionRow) {
    return res.status(401).json({ error: 'Sesión inválida o expirada.' });
  }

  if (new Date(sessionRow.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    clearSessionCookie(req, res);
    return res.status(401).json({ error: 'Tu sesión ha expirado. Inicia sesión nuevamente.' });
  }

  req.user = {
    id: sessionRow.id,
    fullName: sessionRow.full_name,
    email: sessionRow.email,
    createdAt: sessionRow.created_at,
  };

  const storeRow = db
    .prepare('SELECT * FROM stores WHERE user_id = ?')
    .get(sessionRow.id) as DbStoreRow | undefined;

  req.store = storeRow ? mapStoreRow(storeRow) : null;
  return next();
}

export function requireStore(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.store) {
    return res.status(400).json({ error: 'Debes configurar tu tienda antes de continuar.' });
  }
  return next();
}
