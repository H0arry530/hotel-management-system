// Staff auth. Each staff member has their own login and a role (see PERMISSIONS in the shared
// package). The session is an HMAC-signed, HttpOnly cookie: "<staff id>.<expiry>.<signature>".
// The signature also covers the stored password hash, so changing a password ends old sessions.
import crypto from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { can, type Permission, type SessionStaff } from '@grandhaven/shared';
import type { Config } from './config.js';
import type { Db, StaffRow } from './db.js';
import { AppError } from './errors.js';
import { DUMMY_HASH, verifyPassword } from './passwords.js';
import { createLimiter } from './ratelimit.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      /** Set by requireStaff for logged-in requests. */
      staff?: SessionStaff;
    }
  }
}

const COOKIE = 'hb_staff';
const TTL_MS = 12 * 60 * 60 * 1000;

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

/** Compares two strings in constant time, whatever their lengths. */
function safeEqual(a: string, b: string) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export const toSessionStaff = (s: StaffRow): SessionStaff => ({ id: s.id, name: s.name, email: s.email, role: s.role });

export interface Auth {
  /** Checks credentials and returns the staff member. Throws 401 when wrong, 429 after too many failures. */
  login(email: string, password: string, ip: string): Promise<StaffRow>;
  startSession(res: Response, staff: StaffRow): void;
  endSession(res: Response): void;
  /** The logged-in, still-active staff member, or null. */
  currentStaff(req: Request): Promise<SessionStaff | null>;
  /** Middleware: 401 unless logged in. Writes with a body must be JSON, which a cross-site form cannot send (CSRF guard). */
  requireStaff: RequestHandler;
  /** Middleware: 403 unless the logged-in staff member's role has this permission. */
  allow(permission: Permission): RequestHandler;
}

export function createAuth(config: Config, db: Db, now: () => Date): Auth {
  const sign = (payload: string, passwordHash: string) =>
    crypto.createHmac('sha256', config.admin.sessionSecret).update(`${payload}.${passwordHash}`).digest('base64url');
  // Failed logins only, counted per address and per email, so a shared office IP or a
  // proxy can't lock everyone out with one typo-prone colleague, and guessing one account is slow.
  const failuresByIp = createLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
  const failuresByEmail = createLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
  const secure = config.secureCookies ? '; Secure' : '';
  const byEmail = (email: string) =>
    db.one<StaffRow>('SELECT * FROM staff WHERE email = $1', [email.trim().toLowerCase()]);
  const byId = (id: number) => db.one<StaffRow>('SELECT * FROM staff WHERE id = $1', [id]);

  async function currentStaff(req: Request): Promise<SessionStaff | null> {
    const token = readCookie(req, COOKIE);
    const [id, expires, signature] = token?.split('.') ?? [];
    if (!id || !expires || !signature || !/^\d+$/.test(id)) return null;
    if (!(Number(expires) > now().getTime())) return null;
    const staff = await byId(Number(id));
    if (!staff || !staff.active) return null;
    if (!safeEqual(sign(`${id}.${expires}`, staff.password_hash), signature)) return null;
    return toSessionStaff(staff);
  }

  return {
    async login(email, password, ip) {
      const key = email.trim().toLowerCase();
      if (failuresByIp.isLimited(ip) || failuresByEmail.isLimited(key)) {
        throw new AppError('Too many attempts. Try again in 15 minutes.', 429);
      }
      const staff = await byEmail(key);
      // Always run the hash check, so timing does not reveal whether the email exists.
      const ok = verifyPassword(password, staff?.password_hash ?? DUMMY_HASH);
      if (!staff || !ok || !staff.active) {
        failuresByIp.hit(ip);
        failuresByEmail.hit(key);
        throw new AppError(
          staff && ok ? 'This account has been switched off. Ask a manager.' : 'Incorrect email or password.',
          401,
        );
      }
      await db.run('UPDATE staff SET last_login_at = $1 WHERE id = $2', [now(), staff.id]);
      return staff;
    },
    startSession(res, staff) {
      const payload = `${staff.id}.${now().getTime() + TTL_MS}`;
      const token = `${payload}.${sign(payload, staff.password_hash)}`;
      res.setHeader(
        'Set-Cookie',
        `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL_MS / 1000}${secure}`,
      );
    },
    endSession(res) {
      res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
    },
    currentStaff,
    async requireStaff(req, res, next) {
      const staff = await currentStaff(req);
      if (!staff) {
        res.status(401).json({ error: 'Please log in.' });
        return;
      }
      // Forms on other sites can POST plain form data with our cookie, but not JSON (and not
      // PUT, PATCH or DELETE at all), so writes with a body must be JSON.
      if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
        res.status(415).json({ error: 'Expected JSON.' });
        return;
      }
      res.locals.staff = staff;
      next();
    },
    allow(permission) {
      return (_req, res, next) => {
        if (!can(res.locals.staff?.role, permission)) {
          res.status(403).json({ error: 'Your role does not have access to this. Ask a manager.' });
          return;
        }
        next();
      };
    },
  };
}
