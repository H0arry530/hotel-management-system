import type { HotelInfo } from '../shared/types.js';

export interface Config {
  port: number;
  baseUrl: string;
  isProduction: boolean;
  /** Sample data in memory, simulated payments, no email. On by default on Vercel. */
  demo: boolean;
  trustProxy: boolean | number | string;
  /** SQLite file path, or ":memory:". */
  dbPath: string;
  hotel: HotelInfo;
  allowPayAtHotel: boolean;
  holdMinutes: number;
  limits: {
    bookingsPerIpPerHour: number;
    payAtHotelMaxRooms: number;
    payAtHotelMaxActive: number;
  };
  admin: { email: string; password: string; sessionSecret: string };
  paystack: { secretKey: string; publicKey: string };
  paymentSimulator: boolean;
  demoLogin: { email: string; password: string } | null;
  smtp: { host: string; port: number; secure: boolean; user: string; pass: string; from: string };
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n - ${problems.join('\n - ')}`);
    this.name = 'ConfigError';
  }
}

type Env = Record<string, string | undefined>;

const DEMO_ADMIN = { email: 'demo@example.com', password: 'demo1234' } as const;
const DEFAULT_PASSWORD = 'change-me-now';
const DEV_SECRET = 'dev-only-insecure-secret';

const bool = (v: string | undefined, fallback: boolean) =>
  v === undefined || v === '' ? fallback : /^(1|true|yes)$/i.test(v);

const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) && n > 0 ? n : fallback;
};

function parseTrustProxy(v: string | undefined): boolean | number | string {
  if (v === undefined || v === '' || /^(0|false|no)$/i.test(v)) return false;
  if (/^(true|yes)$/i.test(v)) return 1; // one proxy hop (Nginx, Caddy, Render, Railway...)
  if (/^\d+$/.test(v)) return Number(v);
  return v; // e.g. "loopback" or a list of proxy addresses
}

function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Reads settings from environment variables. Throws ConfigError when they are unsafe or invalid. */
export function loadConfig(env: Env = process.env): Config {
  const onVercel = Boolean(env.VERCEL);
  const demo = bool(env.DEMO_MODE, onVercel);
  const isProduction = env.NODE_ENV === 'production';
  const port = num(env.PORT, 3000);

  // On Vercel, fall back to the deployment's own address so payment links work.
  const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  const baseUrl = (env.BASE_URL || (vercelHost ? `https://${vercelHost}` : `http://localhost:${port}`)).replace(
    /\/$/,
    '',
  );

  const hotelName = env.HOTEL_NAME || 'Grand Haven Hotel';
  const contactEmail = env.CONTACT_EMAIL || 'reservations@example.com';

  const adminPassword = env.ADMIN_PASSWORD || (demo ? DEMO_ADMIN.password : DEFAULT_PASSWORD);
  const paystackSecret = env.PAYSTACK_SECRET_KEY || '';

  const config: Config = {
    port,
    baseUrl,
    isProduction,
    demo,
    // Vercel's edge overwrites X-Forwarded-For with the real client address, so trusting it there is safe.
    trustProxy: env.TRUST_PROXY === undefined && onVercel ? 1 : parseTrustProxy(env.TRUST_PROXY),
    dbPath: env.DB_PATH || (demo ? ':memory:' : 'data/hotel.db'),
    hotel: {
      name: hotelName,
      tagline: env.HOTEL_TAGLINE || 'Comfort, calm and great service in the heart of the city',
      address: env.HOTEL_ADDRESS || '12 Example Street, Lagos, Nigeria',
      email: contactEmail,
      phone: env.CONTACT_PHONE || '+234 800 000 0000',
      whatsapp: (env.WHATSAPP_NUMBER || '2348000000000').replace(/\D/g, ''),
      currency: env.CURRENCY || 'NGN',
      checkInTime: env.CHECK_IN_TIME || '14:00',
      checkOutTime: env.CHECK_OUT_TIME || '12:00',
      timezone: env.HOTEL_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    allowPayAtHotel: bool(env.ALLOW_PAY_AT_HOTEL, true),
    holdMinutes: num(env.PAYMENT_HOLD_MINUTES, 30),
    limits: {
      bookingsPerIpPerHour: num(env.BOOKINGS_PER_IP_PER_HOUR, 5),
      payAtHotelMaxRooms: num(env.PAY_AT_HOTEL_MAX_ROOMS, 3),
      payAtHotelMaxActive: num(env.PAY_AT_HOTEL_MAX_ACTIVE, 2),
    },
    admin: {
      email: (env.ADMIN_EMAIL || (demo ? DEMO_ADMIN.email : 'admin@example.com')).toLowerCase(),
      password: adminPassword,
      sessionSecret: env.SESSION_SECRET || DEV_SECRET,
    },
    paystack: { secretKey: paystackSecret, publicKey: env.PAYSTACK_PUBLIC_KEY || '' },
    // Demo mode never takes real money, even if a key is set.
    paymentSimulator: demo || (bool(env.PAYMENT_SIMULATOR, false) && !paystackSecret && !isProduction),
    demoLogin: demo && adminPassword === DEMO_ADMIN.password ? { ...DEMO_ADMIN } : null,
    smtp: {
      host: demo ? '' : env.SMTP_HOST || '', // demo never sends real email
      port: num(env.SMTP_PORT, 587),
      secure: bool(env.SMTP_SECURE, false),
      user: env.SMTP_USER || '',
      pass: env.SMTP_PASS || '',
      from: env.MAIL_FROM || `${hotelName} <${contactEmail}>`,
    },
  };

  const problems: string[] = [];
  if (!isValidTimeZone(config.hotel.timezone)) {
    problems.push(`HOTEL_TIMEZONE "${config.hotel.timezone}" is not a valid time zone (example: Africa/Lagos)`);
  }
  if (isProduction && !demo) {
    if (!paystackSecret) problems.push('PAYSTACK_SECRET_KEY is not set');
    if (bool(env.PAYMENT_SIMULATOR, false)) problems.push('PAYMENT_SIMULATOR must be off');
    if (adminPassword === DEFAULT_PASSWORD) problems.push('ADMIN_PASSWORD is still the default');
    const secret = config.admin.sessionSecret;
    if (secret.length < 24 || /replace|dev-only/.test(secret))
      problems.push('SESSION_SECRET must be a long random string');
  }
  if (problems.length) throw new ConfigError(problems);
  return config;
}
