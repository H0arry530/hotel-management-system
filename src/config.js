require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const env = process.env;
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes)$/i.test(v));

const config = {
  port: Number(env.PORT) || 3000,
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
  },

  allowPayAtHotel: bool(env.ALLOW_PAY_AT_HOTEL, true),
  holdMinutes: Number(env.PAYMENT_HOLD_MINUTES) || 30,

  admin: {
    email: env.ADMIN_EMAIL || 'admin@example.com',
    password: env.ADMIN_PASSWORD || 'change-me-now',
    sessionSecret: env.SESSION_SECRET || 'dev-only-insecure-secret',
  },

  paystack: {
    secretKey: env.PAYSTACK_SECRET_KEY || '',
    publicKey: env.PAYSTACK_PUBLIC_KEY || '',
  },

  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT) || 587,
    secure: bool(env.SMTP_SECURE, false),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || `${env.HOTEL_NAME || 'Hotel'} <${env.CONTACT_EMAIL || 'reservations@example.com'}>`,
  },
};

// Payment simulator: only when no Paystack key is set and not in production.
config.paymentSimulator = !config.paystack.secretKey && !config.isProduction;

if (config.isProduction) {
  const problems = [];
  if (!config.paystack.secretKey) problems.push('PAYSTACK_SECRET_KEY is not set');
  if (config.admin.password === 'change-me-now') problems.push('ADMIN_PASSWORD is still the default');
  if (config.admin.sessionSecret.length < 24 || /replace|dev-only/.test(config.admin.sessionSecret))
    problems.push('SESSION_SECRET must be a long random string');
  if (problems.length) {
    console.error('Refusing to start in production:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
}

module.exports = config;
