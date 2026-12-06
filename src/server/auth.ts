import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/database.ts';
import type { UserRole } from '../shared/types.ts';

const COOKIE_NAME = 'khata_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;
const SCRYPT_KEY_LEN = 32;

// Precomputed dummy hash used to equalize login timing when a mobile number does not exist
export const DUMMY_PIN_HASH =
  'scrypt$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000';

export function hashPin(pin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(pin, salt, SCRYPT_KEY_LEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPin(storedHash: string, pin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, salt, hexKey] = parts;
    if (!salt || !hexKey) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(hexKey, 'hex');
    if (expectedBuf.length !== SCRYPT_KEY_LEN) {
      resolve(false);
      return;
    }
    crypto.scrypt(pin, salt, SCRYPT_KEY_LEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err || derivedKey.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
    });
  });
}

let runtimeSecret: string | null = null;
let warnedMissingSecret = false;
export function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.NODE_ENV === 'production' && !warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn(
      '[security] SESSION_SECRET is not set or shorter than 16 characters; using an ephemeral secret that invalidates sessions on restart.',
    );
  }
  if (!runtimeSecret) {
    runtimeSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeSecret;
}

export interface SessionPayload {
  uid: string;
  sid: string;
  exp: number;
}

export function signSessionToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  );
}

export function setSessionCookie(
  req: Request,
  res: Response,
  uid: string,
  sid: string,
): void {
  const token = signSessionToken({
    uid,
    sid,
    exp: Date.now() + SESSION_TTL_MS,
  });
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAge}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export interface AuthedUser {
  id: string;
  shopId: string;
  name: string;
  mobile: string;
  role: UserRole;
  active: boolean;
}

export interface AuthedRequest extends Request {
  authUser?: AuthedUser;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), microphone=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path.startsWith('/webhooks/')) {
    next();
    return;
  }

  const xRequested = req.headers['x-requested-with'];
  if (xRequested === 'KhataLive') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // fall through to rejection
    }
  }

  // Allow non-browser test clients without Origin only when no session cookie or explicit header is sent?
  // Require either same-origin Origin header or X-Requested-With: KhataLive for CSRF safety.
  res.status(403).json({ code: 'ERR_CSRF_FAILED' });
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[COOKIE_NAME];
  if (!rawToken) {
    res.status(401).json({ code: 'ERR_UNAUTHORIZED' });
    return;
  }

  const session = verifySessionToken(rawToken);
  if (!session) {
    res.status(401).json({ code: 'ERR_UNAUTHORIZED' });
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT u.id, u.name, u.mobile, u.active,
              COALESCE(m.role, u.role) AS role,
              COALESCE(m.shop_id, u.shop_id) AS shop_id
       FROM users u
       LEFT JOIN shop_memberships m ON m.user_id = u.id AND m.shop_id = ?
       WHERE u.id = ?`,
    )
    .get(session.sid, session.uid) as
    | {
        id: string;
        name: string;
        mobile: string;
        active: number;
        role: UserRole;
        shop_id: string;
      }
    | undefined;

  if (!userRow || userRow.active !== 1 || userRow.shop_id !== session.sid) {
    clearSessionCookie(req, res);
    res.status(401).json({ code: 'ERR_UNAUTHORIZED' });
    return;
  }

  req.authUser = {
    id: userRow.id,
    shopId: userRow.shop_id,
    name: userRow.name,
    mobile: userRow.mobile,
    role: userRow.role,
    active: userRow.active === 1,
  };
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ code: 'ERR_UNAUTHORIZED' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ code: 'ERR_FORBIDDEN' });
      return;
    }
    next();
  };
}
