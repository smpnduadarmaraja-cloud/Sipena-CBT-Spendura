import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { UserRole } from '../../src/types/sipena.ts';
import { ENV } from '../config/env.ts';

export interface AuthenticatedActor {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  authMode: 'firebase' | 'lan';
}

export interface AuthRequest extends Request {
  actor?: AuthenticatedActor;
}

// --- Password Hashing (scrypt) ---
export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  if (!password || !storedHash || !salt) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// --- LAN Session Tokens (HMAC-SHA256) ---
interface LanTokenPayload {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  exp: number;
}

export function signLanToken(actor: Omit<LanTokenPayload, 'exp'>, ttlHours = 12): string {
  const payload: LanTokenPayload = {
    ...actor,
    exp: Date.now() + ttlHours * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ENV.SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `lan.${encoded}.${sig}`;
}

export function verifyLanToken(token: string): AuthenticatedActor | null {
  if (!token.startsWith('lan.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ENV.SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as LanTokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      uid: parsed.uid,
      email: parsed.email,
      displayName: parsed.displayName,
      role: parsed.role,
      authMode: 'lan',
    };
  } catch {
    return null;
  }
}

// --- Firebase ID Token Verification via Google SecureToken x509 Certs ---
let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Google public certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpireAt = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

export async function verifyFirebaseJwt(token: string, claimedRole?: UserRole): Promise<AuthenticatedActor | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGoogleCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const signature = Buffer.from(parts[2], 'base64url');
    if (!verifier.verify(certPem, signature)) return null;

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const projectId = firebaseConfig.projectId;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.sub ||
      !payload.exp ||
      payload.exp < nowSec ||
      !payload.email_verified
    ) {
      return null;
    }

    const email = payload.email || '';
    const isBootstrapAdmin = email === 'smpnduadarmaraja@gmail.com';
    const role: UserRole = isBootstrapAdmin ? 'admin' : claimedRole || 'guru';

    return {
      uid: payload.sub,
      email,
      displayName: payload.name || email || 'Pengguna',
      role,
      authMode: 'firebase',
    };
  } catch {
    return null;
  }
}

// --- Express Auth & RBAC Middleware ---
export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autentikasi diperlukan (Bearer token tidak ditemukan).' });
  }
  const token = authHeader.slice('Bearer '.length).trim();

  if (token.startsWith('lan.')) {
    const lanActor = verifyLanToken(token);
    if (!lanActor) {
      return res.status(401).json({ error: 'Sesi LAN tidak valid atau sudah kedaluwarsa.' });
    }
    req.actor = lanActor;
    return next();
  }

  const roleHeader = req.headers['x-sipena-role'];
  const safeRole: UserRole | undefined =
    roleHeader === 'admin' || roleHeader === 'wakakur' || roleHeader === 'guru' || roleHeader === 'peserta'
      ? roleHeader
      : undefined;

  const fbActor = await verifyFirebaseJwt(token, safeRole);
  if (!fbActor) {
    return res.status(401).json({ error: 'Token Firebase tidak valid atau belum terverifikasi.' });
  }
  req.actor = fbActor;
  return next();
}

export function requireRoles(allowed: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    }
    if (!allowed.includes(req.actor.role)) {
      return res.status(403).json({ error: 'Akses ditolak: peran tidak memiliki izin untuk operasi ini.' });
    }
    return next();
  };
}

// --- Sliding Window Rate Limiter ---
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests = 120, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sesaat lagi.' });
    }
    return next();
  };
}
