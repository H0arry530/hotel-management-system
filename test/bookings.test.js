const test = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers')();
const { B, db, sent, day, makeRoomType, guest, expireHold, roomsAvailable, maxRoomsBooked } = h;

const paid = (amount, extra = {}) => ({ status: 'success', amount, currency: 'NGN', ...extra });

test('availability counts per night, so back-to-back bookings share a room', () => {
  const rt = makeRoomType({ total: 1 });
  B.createBooking(guest(rt, { checkIn: day(1), checkOut: day(3), paymentMethod: 'pay_at_hotel' }));
  B.createBooking(guest(rt, { checkIn: day(3), checkOut: day(5), paymentMethod: 'pay_at_hotel' }));
  assert.equal(roomsAvailable(rt, day(1), day(5)), 0);
  assert.equal(roomsAvailable(rt, day(5), day(6)), 1);
});

test('createBooking refuses to overbook', () => {
  const rt = makeRoomType({ total: 1 });
  B.createBooking(guest(rt));
  assert.throws(() => B.createBooking(guest(rt)), (e) => e instanceof B.BookingError && e.status === 409);
});

test('an expired payment hold stops taking up a room', () => {
  const rt = makeRoomType({ total: 1 });
  const b = B.createBooking(guest(rt));
  assert.equal(b.status, 'pending_payment');
  assert.equal(roomsAvailable(rt, day(1), day(3)), 0);
  expireHold(b.id);
  assert.equal(roomsAvailable(rt, day(1), day(3)), 1);
});

test('payment from an older checkout still finds the booking', () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  // The guest retried payment, so a newer reference is stored
  db.prepare('UPDATE bookings SET paystack_reference = ? WHERE id = ?').run(`${b.reference}-bbbbbb`, b.id);
  assert.equal(B.getBookingByPaystackRef(`${b.reference}-bbbbbb`).id, b.id);
  assert.equal(B.getBookingByPaystackRef(`${b.reference}-aaaaaa`).id, b.id);
  assert.equal(B.getBookingByPaystackRef(`${b.reference}`), null);
  assert.equal(B.getBookingByPaystackRef(`${b.reference}-aaaaaa' OR 1=1`), null);
  assert.equal(B.getBookingByPaystackRef('HB-NOTREAL1-aaaaaa'), null);
});

test('applyPayment rejects underpayment and wrong currency', () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  assert.throws(() => B.applyPayment(b, paid(b.total_amount - 1)), /less than/);
  assert.throws(() => B.applyPayment(b, paid(b.total_amount, { currency: 'USD' })), /currency/);
  assert.equal(B.getBookingById(b.id).payment_status, 'unpaid');
});

test('applyPayment confirms a held booking once, even if called twice', () => {
  const rt = makeRoomType();
  const b = B.createBooking(guest(rt));
  sent.length = 0;
  const u1 = B.applyPayment(b, paid(b.total_amount));
  const u2 = B.applyPayment(b, paid(b.total_amount));
  assert.equal(u1.status, 'confirmed');
  assert.equal(u2.payment_status, 'paid');
  assert.equal(u1.hold_expires_at, null);
  assert.equal(sent.filter((m) => m.type === 'sendBookingConfirmation').length, 1);
});

test('late payment is confirmed when the room is still free', () => {
  const rt = makeRoomType({ total: 1 });
  const b = B.createBooking(guest(rt));
  expireHold(b.id);
  db.prepare(`UPDATE bookings SET status = 'expired' WHERE id = ?`).run(b.id);
  const u = B.applyPayment(b, paid(b.total_amount));
  assert.equal(u.status, 'confirmed');
  assert.match(u.admin_notes, /still free/);
});

test('late payment does NOT confirm when the room was taken; it alerts instead', () => {
  const rt = makeRoomType({ total: 1 });
  const late = B.createBooking(guest(rt));
  expireHold(late.id); // not yet swept: still pending_payment, but no longer holding the room
  B.createBooking(guest(rt, { paymentMethod: 'pay_at_hotel' })); // someone else takes it
  sent.length = 0;

  const u = B.applyPayment(late, paid(late.total_amount));
  assert.equal(u.payment_status, 'paid');
  assert.equal(u.status, 'expired');
  assert.match(u.admin_notes, /PAID BUT NOT CONFIRMED/);
  assert.deepEqual(sent.map((m) => m.type), ['sendPaymentNeedsAttention']);
  assert.equal(roomsAvailable(rt, day(1), day(3)), 0); // still exactly one booking on the room
});

test('pay-at-hotel: rooms per reservation are capped', () => {
  const rt = makeRoomType({ total: 10, capacity: 1 });
  assert.throws(
    () => B.createBooking(guest(rt, { paymentMethod: 'pay_at_hotel', rooms: 4 })),
    /more than 3 rooms/
  );
  // Paying online has no such cap
  assert.equal(B.createBooking(guest(rt, { paymentMethod: 'paystack', rooms: 4 })).rooms, 4);
});

test('pay-at-hotel: open unpaid reservations per guest are capped (by email or phone)', () => {
  const rt = makeRoomType({ total: 10 });
  const base = { paymentMethod: 'pay_at_hotel', email: 'repeat@example.com', phone: '08035550000' };
  B.createBooking(guest(rt, base));
  B.createBooking(guest(rt, base));
  assert.throws(() => B.createBooking(guest(rt, base)), /already have 2 unpaid/);
  // Same phone in international format, different email
  assert.throws(
    () => B.createBooking(guest(rt, { ...base, email: 'other@example.com', phone: '+234 803 555 0000' })),
    /already have 2 unpaid/
  );
  // Admin walk-ins are not limited
  const walkIn = B.createBooking(guest(rt, { ...base, paymentMethod: 'cash' }), { source: 'walk_in' });
  assert.equal(walkIn.status, 'confirmed');
});

test('maxRoomsBooked reports the busiest future night', () => {
  const rt = makeRoomType({ total: 5 });
  B.createBooking(guest(rt, { checkIn: day(2), checkOut: day(4), rooms: 2 }));
  B.createBooking(guest(rt, { checkIn: day(3), checkOut: day(6), rooms: 1 }));
  assert.deepEqual(maxRoomsBooked(rt, day(0)), { rooms: 3, night: day(3) });
  assert.deepEqual(maxRoomsBooked(makeRoomType(), day(0)), { rooms: 0, night: null });
});

test('"today" follows the hotel time zone, not the server clock', () => {
  // 23:30 UTC on 1 Jan is already 00:30 on 2 Jan in Lagos (UTC+1)
  assert.equal(h.todayLocal(new Date('2026-01-01T23:30:00Z')), '2026-01-02');
});

test('rate limiter blocks after the limit and resets after the window', async () => {
  const { createLimiter } = require('../src/ratelimit');
  const lim = createLimiter({ windowMs: 50, max: 2 });
  assert.equal(lim.hit('a'), false);
  assert.equal(lim.hit('a'), false);
  assert.equal(lim.hit('a'), true);
  assert.equal(lim.hit('b'), false);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(lim.hit('a'), false);
  assert.equal(lim.size <= 2, true);
});
