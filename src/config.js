require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const env = process.env;
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes)$/i.test(v));

function parseTrustProxy(v) {
  if (v === undefined || v === '' || /^(0|false|no)$/i.test(v)) return false;
  if (/^(true|yes)$/i.test(v)) return 1; // one proxy hop (Nginx, Caddy, Render, Railway...)
  if (/^\d+$/.test(v)) return Number(v);
  return v; // e.g. "loopback" or a list of proxy IPs
}

// Demo mode: sample data in an in-memory database, simulated payments, no real email.
// On by default on Vercel, whose serverless functions cannot keep a database file.
const onVercel = Boolean(env.VERCEL);
const demo = bool(env.DEMO_MODE, onVercel);
const DEMO_ADMIN = { email: 'demo@example.com', password: 'demo1234' };

const config = {
  demo,
  port: Number(env.PORT) || 3000,
  // Express "trust proxy": only set when running behind a reverse proxy, otherwise
  // clients could fake their IP with X-Forwarded-For and dodge rate limits.
  // Vercel's edge overwrites X-Forwarded-For with the real client IP, so trusting it there is safe.
  trustProxy: env.TRUST_PROXY === undefined && onVercel ? 1 : parseTrustProxy(env.TRUST_PROXY),
  dbPath: env.DB_PATH || (demo ? ':memory:' : ''),
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  isProduction: env.NODE_ENV === 'production',

  hotel: {
    name: env.HOTEL_NAME || 'Grand Haven Hotel',
    tagline: env.HOTEL_TAGLINE || 'Comfort, calm and great service in the heart of the city',
    address: env.HOTEL_ADDRESS || '12 Example Street, Lagos, Nigeria',
    email: env.CONTACT_EMAIL || 'reservations@example.com',
    phone: env.CONTACT_PHONE || '+234 800 000 0000',
    whatsapp: (env.WHATSAPP_NUMBER || '2348000000000').replace(/\D/g, ''),
    currency: env.CURRENCY || 'NGN',
    checkInTime: env.CHECK_IN_TIME || '14:00',
    checkOutTime: env.CHECK_OUT_TIME || '12:00',
    // IANA zone used for "today" (arrivals, past-date checks). Defaults to the server's zone.
    timezone: env.HOTEL_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone,
  },

  allowPayAtHotel: bool(env.ALLOW_PAY_AT_HOTEL, true),
  holdMinutes: Number(env.PAYMENT_HOLD_MINUTES) || 30,

  // Limits on online bookings, so nobody can block out the hotel with fake reservations.
  limits: {
    bookingsPerIpPerHour: Number(env.BOOKINGS_PER_IP_PER_HOUR) || 5,
    payAtHotelMaxRooms: Number(env.PAY_AT_HOTEL_MAX_ROOMS) || 3,
    payAtHotelMaxActive: Number(env.PAY_AT_HOTEL_MAX_ACTIVE) || 2, // per email or phone
  },

  admin: {
    email: env.ADMIN_EMAIL || (demo ? DEMO_ADMIN.email : 'admin@example.com'),
    password: env.ADMIN_PASSWORD || (demo ? DEMO_ADMIN.password : 'change-me-now'),
    sessionSecret: env.SESSION_SECRET || 'dev-only-insecure-secret',
  },

  paystack: {
    secretKey: env.PAYSTACK_SECRET_KEY || '',
    publicKey: env.PAYSTACK_PUBLIC_KEY || '',
  },

  smtp: {
    host: demo ? '' : env.SMTP_HOST || '', // demo never sends real email
    port: Number(env.SMTP_PORT) || 587,
    secure: bool(env.SMTP_SECURE, false),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || `${env.HOTEL_NAME || 'Hotel'} <${env.CONTACT_EMAIL || 'reservations@example.com'}>`,
  },
};

try {
  new Intl.DateTimeFormat('en-CA', { timeZone: config.hotel.timezone });
} catch {
  console.error(`HOTEL_TIMEZONE "${config.hotel.timezone}" is not a valid time zone (example: Africa/Lagos).`);
  process.exit(1);
}

// Payment simulator: must be switched on explicitly, needs no Paystack key, never in production.
config.paymentSimulator = demo
  || (bool(env.PAYMENT_SIMULATOR, false) && !config.paystack.secretKey && !config.isProduction);

// Shown on the demo login page, but only while the public demo password is in use.
config.demoLogin = demo && config.admin.password === DEMO_ADMIN.password ? { ...DEMO_ADMIN } : null;

if (config.isProduction && !demo) {
  const problems = [];
  if (!config.paystack.secretKey) problems.push('PAYSTACK_SECRET_KEY is not set');
  if (bool(env.PAYMENT_SIMULATOR, false)) problems.push('PAYMENT_SIMULATOR must be off');
  if (config.admin.password === 'change-me-now') problems.push('ADMIN_PASSWORD is still the default');
  if (config.admin.sessionSecret.length < 24 || /replace|dev-only/.test(config.admin.sessionSecret))
    problems.push('SESSION_SECRET must be a long random string');
  if (problems.length) {
    console.error('Refusing to start in production:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
}

module.exports = config;
