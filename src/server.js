const path = require('path');
const express = require('express');
const config = require('./config');
const { expireStaleHolds } = require('./db');
const seed = require('./seed');
const { createLimiter } = require('./ratelimit');

seed({ quiet: true });
if (config.demo) require('./demo')();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// Keep the raw body for Paystack webhook signature checks
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Basic rate limit for public form posts: 30 per 10 min per IP
const postLimiter = createLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
app.use('/api', (req, res, next) => {
  if (req.method !== 'POST' || req.path.startsWith('/payments/webhook') || req.path.startsWith('/admin')) return next();
  if (postLimiter.hit(req.ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a few minutes or contact us on WhatsApp.' });
  }
  next();
});

// Release unpaid holds. A timer (below) does this on a normal server; serverless hosts
// such as Vercel pause between requests, so also do it on requests, at most once a minute.
let lastSweep = 0;
function sweepHolds() {
  lastSweep = Date.now();
  const n = expireStaleHolds();
  if (n) console.log(`Released ${n} unpaid booking hold(s).`);
}
app.use('/api', (req, res, next) => {
  if (Date.now() - lastSweep > 60 * 1000) sweepHolds();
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

setInterval(sweepHolds, 60 * 1000).unref();

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`${config.hotel.name} is running at ${config.baseUrl}`);
    console.log(`Admin dashboard: ${config.baseUrl}/admin  (login: ${config.admin.email})`);
    if (config.demo) console.log('DEMO MODE: sample data in memory (resets on restart), simulated payments, no email.');
    else if (config.paymentSimulator) console.log('Using the payment SIMULATOR (development only): no real payments are taken.');
    else if (!config.paystack.secretKey) console.log('PAYSTACK_SECRET_KEY is not set: online payment will fail. Set it, or PAYMENT_SIMULATOR=true for testing.');
  });
}

module.exports = app;
