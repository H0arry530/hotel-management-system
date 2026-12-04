// Admin auth: an HMAC-signed, HttpOnly session cookie. There is a single admin account,
// configured with ADMIN_EMAIL / ADMIN_PASSWORD.
import crypto from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { Config } from './config.js';
import { createLimiter } from './ratelimit.js';

const COOKIE = 'hb_admin';
const TTL_MS = 12 * 60 * 60 * 1000;

/** Compares secrets in constant time, whatever their lengths. */
function safeEqual(a: string, b: string) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(v.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export interface Auth {
  checkCredentials(email: string, password: string): boolean;
  /** True when this IP has tried to log in too often (10 tries / 15 min). */
  tooManyAttempts(ip: string): boolean;
  startSession(res: Response): void;
  endSession(res: Response): void;
  isLoggedIn(req: Request): boolean;
  /** Middleware: 401 unless logged in. Writes must be JSON, which a cross-site form cannot send (CSRF guard). */
  requireAdmin: RequestHandler;
}

export function createAuth(config: Config): Auth {
  const sign = (payload: string) =>
    crypto.createHmac('sha256', config.admin.sessionSecret).update(payload).digest('base64url');
  const loginLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
  const secure = config.isProduction ? '; Secure' : '';

  const isLoggedIn = (req: Request) => {
    const token = readCookie(req, COOKIE);
    if (!token) return false;
    const i = token.lastIndexOf('.');
    if (i < 0) return false;
    const payload = token.slice(0, i);
    if (!safeEqual(sign(payload), token.slice(i + 1))) return false;
    const expires = Number(payload.split('.')[1]);
    return Number.isFinite(expires) && expires > Date.now();
  };

  return {
    checkCredentials(email, password) {
      // Check both, always, so timing does not reveal which one was wrong.
      const okEmail = safeEqual(email.trim().toLowerCase(), config.admin.email);
      const okPassword = safeEqual(password, config.admin.password);
      return okEmail && okPassword;
    },
    tooManyAttempts: (ip) => loginLimiter.hit(ip),
    startSession(res) {
      const payload = `admin.${Date.now() + TTL_MS}`;
      const token = `${payload}.${sign(payload)}`;
      res.setHeader(
        'Set-Cookie',
        `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL_MS / 1000}${secure}`,
      );
    },
    endSession(res) {
      res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
    },
    isLoggedIn,
    requireAdmin(req, res, next) {
      if (!isLoggedIn(req)) {
        res.status(401).json({ error: 'Please log in.' });
        return;
      }
      if (req.method !== 'GET' && !req.is('application/json')) {
        res.status(415).json({ error: 'Expected JSON.' });
        return;
      }
      next();
    },
  };
}
