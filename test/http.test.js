const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const KEY = 'sk_test_dummy';
const h = require('./helpers')({ paystackKey: KEY });
const { B, db, day, makeRoomType, guest, sent } = h;

// Never call the real Paystack API from tests.
const paystack = require('../src/paystack');
let verifyImpl = async () => { throw new Error('verify not stubbed'); };
paystack.verify = (...args) => verifyImpl(...args);
paystack.initialize = async ({ reference }) => ({ authorization_url: `https://paystack.test/${reference}`, reference });

const app = require('../src/server');
let base;
let server;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function call(path, { method = 'GET', body, headers = {}, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, headers: res.headers };
}

function webhook(event, { signature } = {}) {
  const raw = JSON.stringify(event);
  const sig = signature ?? crypto.createHmac('sha512', KEY).update(raw).digest('hex');
  return call('/api/payments/webhook', { method: 'POST', raw, headers: { 'x-paystack-signature': sig } });
}

let cookie;
async function admin(path, opts = {}) {
  if (!cookie) {
    const res = await fetch(base + '/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@test.local', password: 'test-password' }),
    });
    assert.equal(res.status, 200);
    cookie = res.headers.get('set-cookie').split(';')[0];
  }
  return call('/api/admin' + path, { ...opts, headers: { cookie, ...(opts.headers || {}) } });
}

test('payment simulator is off unless explicitly enabled', async () => {
  const { json } = await call('/api/config');
  assert.equal(json.paymentSimulator, false);
});

test('webhook rejects a bad signature', async () => {
  const res = await webhook({ event: 'charge.success', data: { reference: 'x' } }, { signature: 'nope' });
  assert.equal(res.status, 401);
});

test('webhook confirms a booking paid through an older checkout', async () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  db.prepare('UPDATE bookings SET paystack_reference = ? WHERE id = ?').run(`${b.reference}-222222`, b.id);
  const oldRef = `${b.reference}-111111`;
  verifyImpl = async (ref) => {
    assert.equal(ref, oldRef); // verified with the reference that was actually paid
    return { status: 'success', amount: b.total_amount, currency: 'NGN' };
  };
  const res = await webhook({ event: 'charge.success', data: { reference: oldRef } });
  assert.equal(res.status, 200);
  const u = B.getBookingById(b.id);
  assert.equal(u.payment_status, 'paid');
  assert.equal(u.status, 'confirmed');
});

test('payment return page also accepts an older checkout reference', async () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  db.prepare('UPDATE bookings SET paystack_reference = ? WHERE id = ?').run(`${b.reference}-222222`, b.id);
  verifyImpl = async () => ({ status: 'success', amount: b.total_amount, currency: 'NGN' });
  const res = await call(`/api/payments/verify?reference=${b.reference}-111111`);
  assert.equal(res.status, 200);
  assert.equal(res.json.booking.status, 'confirmed');
});

test('webhook asks Paystack to retry (500) when verification fails temporarily', async () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  verifyImpl = async () => { throw new Error('network down'); };
  const ref = `${b.reference}-333333`;
  const res = await webhook({ event: 'charge.success', data: { reference: ref } });
  assert.equal(res.status, 500);
  assert.equal(B.getBookingById(b.id).payment_status, 'unpaid');

  verifyImpl = async () => ({ status: 'success', amount: b.total_amount, currency: 'NGN' });
  assert.equal((await webhook({ event: 'charge.success', data: { reference: ref } })).status, 200);
  assert.equal(B.getBookingById(b.id).payment_status, 'paid');
});

test('webhook does not retry a payment that can never apply (underpaid)', async () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  verifyImpl = async () => ({ status: 'success', amount: 1, currency: 'NGN' });
  const res = await webhook({ event: 'charge.success', data: { reference: `${b.reference}-444444` } });
  assert.equal(res.status, 200);
  assert.equal(B.getBookingById(b.id).payment_status, 'unpaid');
});

test('admin cannot set a booking back to "Awaiting payment"', async () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt, { paymentMethod: 'pay_at_hotel' }));
  const res = await admin(`/bookings/${b.id}`, { method: 'PATCH', body: { status: 'pending_payment' } });
  assert.equal(res.status, 400);
});

test('admin cannot confirm a booking whose hold lapsed if the room was re-let', async () => {
  const rt = makeRoomType({ total: 1 });
  const lapsed = B.createBooking(guest(rt));
  h.expireHold(lapsed.id);
  B.createBooking(guest(rt, { paymentMethod: 'pay_at_hotel' }));
  const res = await admin(`/bookings/${lapsed.id}`, { method: 'PATCH', body: { status: 'confirmed' } });
  assert.equal(res.status, 409);
});

test('admin cannot lower a room count below what is already booked', async () => {
  const rt = makeRoomType({ total: 3, capacity: 2, price: 10000 });
  B.createBooking(guest(rt, { rooms: 2, guests: 2 }));
  const body = { name: 'Test', price_per_night: 10000, capacity: 2, total_rooms: 1 };
  const low = await admin(`/room-types/${rt}`, { method: 'PUT', body });
  assert.equal(low.status, 409);
  assert.match(low.json.error, /2 rooms of this type are already booked/);
  const ok = await admin(`/room-types/${rt}`, { method: 'PUT', body: { ...body, total_rooms: 2 } });
  assert.equal(ok.status, 200);
});

test('dashboard "occupied tonight" matches the forecast', async () => {
  const { json } = await admin('/stats');
  assert.equal(json.occupiedTonight, json.forecast[0].occupied);
});

test('X-Forwarded-For is ignored by default, so it cannot dodge the login limit', async () => {
  let last;
  for (let i = 0; i < 11; i++) {
    last = await call('/api/admin/login', {
      method: 'POST', body: { email: 'x@y.z', password: 'wrong' }, headers: { 'X-Forwarded-For': `10.0.0.${i}` },
    });
  }
  assert.equal(last.status, 429);
});

test('online bookings are capped per IP', async () => {
  const rt = makeRoomType({ total: 20 });
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const res = await call('/api/bookings', { method: 'POST', body: { ...guest(rt), paymentMethod: 'paystack' } });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
  sent.length = 0;
});
