const path = require('path');
const express = require('express');
const config = require('./config');
const { expireStaleHolds } = require('./db');
const seed = require('./seed');

seed({ quiet: true });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Keep the raw body for Paystack webhook signature checks
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Basic rate limit for public form posts: 30 per 10 min per IP
const hits = new Map();
app.use('/api', (req, res, next) => {
  if (req.method !== 'POST' || req.path.startsWith('/payments/webhook') || req.path.startsWith('/admin')) return next();
  const now = Date.now();
  const rec = hits.get(req.ip) || { n: 0, t: now };
  if (now - rec.t > 10 * 60 * 1000) { rec.n = 0; rec.t = now; }
  rec.n += 1;
  hits.set(req.ip, rec);
  if (rec.n > 30) return res.status(429).json({ error: 'Too many requests. Please wait a few minutes or contact us on WhatsApp.' });
  next();
});

app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/public'));

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Errors -> JSON
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.expose && status !== 502 ? 'Something went wrong. Please try again.' : err.message });
});

// Release unpaid holds every minute
setInterval(() => {
  const n = expireStaleHolds();
  if (n) console.log(`Released ${n} unpaid booking hold(s).`);
}, 60 * 1000).unref();

app.listen(config.port, () => {
  console.log(`${config.hotel.name} is running at ${config.baseUrl}`);
  console.log(`Admin dashboard: ${config.baseUrl}/admin  (login: ${config.admin.email})`);
  if (config.paymentSimulator) console.log('Paystack key not set: using the payment SIMULATOR (development only).');
});
