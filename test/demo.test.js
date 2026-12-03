const test = require('node:test');
const assert = require('node:assert/strict');

// Simulate Vercel in production with nothing configured: demo mode must switch on by itself.
for (const k of ['DEMO_MODE', 'DB_PATH', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'SESSION_SECRET', 'PAYMENT_SIMULATOR', 'TRUST_PROXY', 'SMTP_HOST']) {
  process.env[k] = '';
}
delete process.env.DEMO_MODE;
delete process.env.TRUST_PROXY;
Object.assign(process.env, { VERCEL: '1', NODE_ENV: 'production', PAYSTACK_SECRET_KEY: 'sk_live_should_be_ignored' });

const config = require('../src/config');
const app = require('../src/server');
const { db } = require('../src/db');

let base, server;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

test('demo mode turns on by itself on Vercel, in memory, with simulated payments and no email', () => {
  assert.equal(config.demo, true);
  assert.equal(config.dbPath, ':memory:');
  assert.equal(config.paymentSimulator, true); // even though a Paystack key is set
  assert.equal(config.smtp.host, '');
  assert.equal(config.trustProxy, 1);
});

test('demo data is loaded and shows on the dashboard', async () => {
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n >= 10);
  const { demoLogin, demo } = await (await fetch(base + '/api/config')).json();
  assert.equal(demo, true);
  const login = await fetch(base + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(demoLogin),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const stats = await (await fetch(base + '/api/admin/stats', { headers: { cookie } })).json();
  assert.ok(stats.inHouse >= 3);
  assert.ok(stats.arrivalsToday >= 2);
  assert.ok(stats.departuresToday >= 1);
  assert.ok(stats.unreadMessages >= 2);
});

test('a guest can book and pay with the simulator end to end', async () => {
  const day = (n) => require('../src/db').addDays(require('../src/db').todayLocal(), n);
  const res = await fetch(base + '/api/bookings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomTypeId: 1, checkIn: day(20), checkOut: day(22), rooms: 1, guests: 1,
      name: 'Demo Visitor', email: 'visitor@example.com', phone: '08030000000', paymentMethod: 'paystack',
    }),
  });
  assert.equal(res.status, 201);
  const { paymentUrl } = await res.json();
  const psRef = new URL(paymentUrl).searchParams.get('reference');
  const verify = await (await fetch(`${base}/api/payments/verify?reference=${psRef}`)).json();
  assert.equal(verify.booking.status, 'confirmed');
  assert.equal(verify.booking.paymentStatus, 'paid');
});

test('the demo login is offered while the demo password is in use', () => {
  // config.demoLogin is only set while the public demo password is in use
  assert.deepEqual(config.demoLogin, { email: 'demo@example.com', password: 'demo1234' });
});
