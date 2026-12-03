// Minimal admin auth: HMAC-signed, HttpOnly session cookie.
const crypto = require('crypto');
const config = require('./config');
const { createLimiter } = require('./ratelimit');

const COOKIE = 'hb_admin';
const TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const sign = (payload) => crypto.createHmac('sha256', config.admin.sessionSecret).update(payload).digest('base64url');

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function setSession(res) {
  const expires = Date.now() + TTL_MS;
  const payload = `admin.${expires}`;
  const token = `${payload}.${sign(payload)}`;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL_MS / 1000}${config.isProduction ? '; Secure' : ''}`
  );
}

function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
}

function isLoggedIn(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return false;
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  if (!safeEqual(sign(payload), sig)) return false;
  const expires = Number(payload.split('.')[1]);
  return Number.isFinite(expires) && expires > Date.now();
}

// Login throttle: 10 attempts / 15 min per IP.
const loginLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
const tooManyAttempts = (ip) => loginLimiter.hit(ip);

function checkCredentials(email, password) {
  const okEmail = safeEqual(String(email || '').toLowerCase().trim(), config.admin.email.toLowerCase());
  const okPass = safeEqual(String(password || ''), config.admin.password);
  return okEmail && okPass;
}

function requireAdmin(req, res, next) {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'Please log in.' });
  // CSRF guard: admin writes must be JSON (cannot be sent by a plain cross-site form).
  if (req.method !== 'GET' && !req.is('application/json')) {
    return res.status(415).json({ error: 'Expected JSON.' });
  }
  next();
}

module.exports = { setSession, clearSession, isLoggedIn, checkCredentials, requireAdmin, tooManyAttempts };
