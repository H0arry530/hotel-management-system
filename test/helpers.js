// Test setup: in-memory database, fixed settings, and emails captured instead of sent.
// Must run before anything in src/ is required (config is read once, at load).

function setup({ paystackKey = '' } = {}) {
  Object.assign(process.env, {
    DB_PATH: ':memory:',
    NODE_ENV: 'test',
    HOTEL_TIMEZONE: 'Africa/Lagos',
    CURRENCY: 'NGN',
    SMTP_HOST: '',
    PAYSTACK_SECRET_KEY: paystackKey,
    PAYMENT_SIMULATOR: 'false',
    TRUST_PROXY: 'false',
    ALLOW_PAY_AT_HOTEL: 'true',
    PAYMENT_HOLD_MINUTES: '30',
    BOOKINGS_PER_IP_PER_HOUR: '5',
    PAY_AT_HOTEL_MAX_ROOMS: '3',
    PAY_AT_HOTEL_MAX_ACTIVE: '2',
    ADMIN_EMAIL: 'admin@test.local',
    ADMIN_PASSWORD: 'test-password',
    SESSION_SECRET: 'test-secret-test-secret-test-secret',
  });

  const sent = [];
  const mailer = require('../src/mailer');
  for (const name of Object.keys(mailer)) {
    mailer[name] = async (arg) => { sent.push({ type: name, arg }); };
  }

  const dbm = require('../src/db');
  const B = require('../src/bookings');

  const day = (n) => dbm.addDays(dbm.todayLocal(), n);

  let n = 0;
  function makeRoomType({ total = 1, capacity = 2, price = 10000 } = {}) {
    n += 1;
    return Number(dbm.db.prepare(
      `INSERT INTO room_types (name, price_per_night, capacity, total_rooms) VALUES (?, ?, ?, ?)`
    ).run(`Test Room ${n}`, price, capacity, total).lastInsertRowid);
  }

  let g = 0;
  /** Booking input for a new, unique guest. */
  function guest(roomTypeId, extra = {}) {
    g += 1;
    return {
      roomTypeId, checkIn: day(1), checkOut: day(3), rooms: 1, guests: 1,
      name: `Guest ${g}`, email: `guest${g}@example.com`, phone: `0803000${String(g).padStart(4, '0')}`,
      paymentMethod: 'paystack', ...extra,
    };
  }

  /** Pretend a booking's payment hold ran out a minute ago (without the sweeper running). */
  function expireHold(id) {
    const past = new Date(Date.now() - 60000).toISOString().replace('T', ' ').slice(0, 19);
    dbm.db.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id = ?').run(past, id);
  }

  return { ...dbm, B, sent, day, makeRoomType, guest, expireHold };
}

module.exports = setup;
