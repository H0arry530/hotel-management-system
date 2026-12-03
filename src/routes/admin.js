const express = require('express');
const {
  db, todayLocal, roomsAvailable, maxRoomsBooked, holdsInventory, parseRoomType, isValidDate, addDays,
} = require('../db');
const auth = require('../auth');
const B = require('../bookings');

const router = express.Router();

// ---------- auth ----------
router.post('/login', (req, res) => {
  if (auth.tooManyAttempts(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (!auth.checkCredentials(req.body?.email, req.body?.password)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  auth.setSession(res);
  res.json({ ok: true });
});

router.post('/logout', (req, res) => { auth.clearSession(res); res.json({ ok: true }); });
router.get('/me', (req, res) => res.json({ loggedIn: auth.isLoggedIn(req) }));

router.use(auth.requireAdmin);

// ---------- dashboard ----------
router.get('/stats', (req, res) => {
  const today = todayLocal();
  const monthStart = today.slice(0, 8) + '01';
  const one = (sql, ...p) => db.prepare(sql).get(...p);

  const totalRooms = one('SELECT COALESCE(SUM(total_rooms),0) AS n FROM room_types WHERE active = 1').n;

  // Occupancy for the next 14 nights (rooms taken includes unpaid online holds)
  const types = db.prepare('SELECT id FROM room_types WHERE active = 1').all();
  const forecast = [];
  for (let i = 0; i < 14; i++) {
    const night = addDays(today, i);
    const next = addDays(night, 1);
    const free = types.reduce((s, t) => s + roomsAvailable(t.id, night, next), 0);
    forecast.push({ date: night, occupied: totalRooms - free, total: totalRooms });
  }
  const occupied = forecast[0].occupied; // same rule as the forecast and the booking form

  res.json({
    today,
    totalRooms,
    occupiedTonight: occupied,
    occupancyPct: totalRooms ? Math.round((occupied / totalRooms) * 100) : 0,
    arrivalsToday: one(`SELECT COUNT(*) AS n FROM bookings WHERE check_in = ? AND status = 'confirmed'`, today).n,
    departuresToday: one(`SELECT COUNT(*) AS n FROM bookings WHERE check_out = ? AND status = 'checked_in'`, today).n,
    inHouse: one(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'checked_in'`).n,
    pendingPayment: one(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending_payment'`).n,
    revenueThisMonth: one(
      `SELECT COALESCE(SUM(total_amount),0) AS n FROM bookings WHERE payment_status = 'paid' AND substr(paid_at,1,10) >= ?`, monthStart
    ).n,
    outstandingBalance: one(
      `SELECT COALESCE(SUM(total_amount),0) AS n FROM bookings WHERE payment_status = 'unpaid' AND status IN ('confirmed','checked_in')`
    ).n,
    unreadMessages: one('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0').n,
    forecast,
  });
});

// ---------- bookings ----------
router.get('/bookings', (req, res) => {
  const where = [];
  const params = [];
  const { status, q, view } = req.query;
  const today = todayLocal();
  if (status) { where.push('b.status = ?'); params.push(status); }
  if (view === 'arrivals') { where.push(`b.check_in = ? AND b.status = 'confirmed'`); params.push(today); }
  if (view === 'departures') { where.push(`b.check_out = ? AND b.status = 'checked_in'`); params.push(today); }
  if (view === 'inhouse') where.push(`b.status = 'checked_in'`);
  if (view === 'upcoming') { where.push(`b.check_in >= ? AND b.status IN ('confirmed','pending_payment')`); params.push(today); }
  if (q) {
    where.push('(b.reference LIKE ? OR b.guest_name LIKE ? OR b.guest_email LIKE ? OR b.guest_phone LIKE ?)');
    const like = `%${String(q).trim()}%`;
    params.push(like, like, like, like);
  }
  const rows = db.prepare(
    `SELECT b.*, r.name AS room_name FROM bookings b JOIN room_types r ON r.id = b.room_type_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY ${view === 'upcoming' ? 'b.check_in ASC' : 'b.created_at DESC'} LIMIT 500`
  ).all(...params);
  res.json({ bookings: rows });
});

// Walk-in / phone booking
router.post('/bookings', (req, res, next) => {
  try {
    const booking = B.createBooking(req.body || {}, { source: 'walk_in' });
    res.status(201).json({ booking });
  } catch (err) { next(err); }
});

const STATUSES = ['pending_payment', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired'];
const PAY_STATUSES = ['unpaid', 'paid', 'refunded'];
const PAY_METHODS = ['paystack', 'pay_at_hotel', 'cash', 'transfer', 'pos'];

router.patch('/bookings/:id', (req, res) => {
  const b = B.getBookingById(Number(req.params.id));
  if (!b) return res.status(404).json({ error: 'Booking not found.' });
  const { status, paymentStatus, paymentMethod, adminNotes } = req.body || {};

  if (status !== undefined && !STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  if (paymentStatus !== undefined && !PAY_STATUSES.includes(paymentStatus)) return res.status(400).json({ error: 'Invalid payment status.' });
  if (paymentMethod !== undefined && !PAY_METHODS.includes(paymentMethod)) return res.status(400).json({ error: 'Invalid payment method.' });

  // "Awaiting payment" only comes from the online checkout, which sets a hold expiry.
  // Set by hand it would have no expiry and never release or count its rooms.
  if (status === 'pending_payment' && b.status !== 'pending_payment') {
    return res.status(400).json({ error: 'A booking cannot be set back to "Awaiting payment". Leave it confirmed and unpaid instead.' });
  }

  // Making a booking active again (restoring a cancelled/expired one, confirming one whose
  // hold ran out, undoing a check-out) must not overbook.
  if (status && ['confirmed', 'checked_in'].includes(status) && !holdsInventory(b)) {
    if (roomsAvailable(b.room_type_id, b.check_in, b.check_out, b.id) < b.rooms) {
      return res.status(409).json({ error: 'Not enough rooms free for these dates to restore this booking.' });
    }
  }

  db.prepare(
    `UPDATE bookings SET
       status = COALESCE(?, status),
       payment_status = COALESCE(?, payment_status),
       payment_method = COALESCE(?, payment_method),
       paid_at = CASE WHEN ? = 'paid' AND paid_at IS NULL THEN ? ELSE paid_at END,
       hold_expires_at = CASE WHEN COALESCE(?, status) != 'pending_payment' THEN NULL ELSE hold_expires_at END,
       admin_notes = COALESCE(?, admin_notes),
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    status ?? null, paymentStatus ?? null, paymentMethod ?? null,
    paymentStatus ?? null, new Date().toISOString(),
    status ?? null,
    adminNotes !== undefined ? B.clean(adminNotes, 2000) : null,
    b.id
  );
  res.json({ booking: B.getBookingById(b.id) });
});

// ---------- room types ----------
router.get('/room-types', (req, res) => {
  const today = todayLocal();
  const rows = db.prepare('SELECT * FROM room_types ORDER BY price_per_night').all().map(parseRoomType)
    .map((r) => ({ ...r, availableTonight: roomsAvailable(r.id, today, addDays(today, 1)) }));
  res.json({ roomTypes: rows });
});

function roomTypeFields(body) {
  const name = B.clean(body.name, 100);
  const price = Number(body.price_per_night);
  const capacity = parseInt(body.capacity, 10);
  const total = parseInt(body.total_rooms, 10);
  if (!name) throw new B.BookingError('Name is required.');
  if (!Number.isFinite(price) || price <= 0) throw new B.BookingError('Price must be a positive number.');
  if (!(capacity >= 1)) throw new B.BookingError('Capacity must be at least 1.');
  if (!(total >= 0)) throw new B.BookingError('Number of rooms must be 0 or more.');
  const image = B.clean(body.image_url, 500);
  if (image && !/^https?:\/\//i.test(image) && !image.startsWith('/')) throw new B.BookingError('Image URL must start with http(s):// or /');
  const amenities = (Array.isArray(body.amenities) ? body.amenities : String(body.amenities || '').split(','))
    .map((a) => B.clean(a, 60)).filter(Boolean).slice(0, 20);
  return {
    name, description: B.clean(body.description, 2000), price: Math.round(price), capacity, total,
    image, amenities: JSON.stringify(amenities), active: body.active === false ? 0 : 1,
  };
}

router.post('/room-types', (req, res, next) => {
  try {
    const f = roomTypeFields(req.body || {});
    const info = db.prepare(
      `INSERT INTO room_types (name, description, price_per_night, capacity, total_rooms, image_url, amenities, active)
       VALUES (@name, @description, @price, @capacity, @total, @image, @amenities, @active)`
    ).run(f);
    res.status(201).json({ roomType: parseRoomType(db.prepare('SELECT * FROM room_types WHERE id = ?').get(info.lastInsertRowid)) });
  } catch (err) { next(err); }
});

router.put('/room-types/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM room_types WHERE id = ?').get(id)) return res.status(404).json({ error: 'Not found.' });
    const f = roomTypeFields(req.body || {});
    // Don't allow fewer rooms than are already booked on some future night.
    const busiest = maxRoomsBooked(id, todayLocal());
    if (f.total < busiest.rooms) {
      throw new B.BookingError(
        `${busiest.rooms} rooms of this type are already booked on ${busiest.night}. `
        + 'Move or cancel those bookings before lowering the number of rooms.',
        409
      );
    }
    db.prepare(
      `UPDATE room_types SET name=@name, description=@description, price_per_night=@price, capacity=@capacity,
         total_rooms=@total, image_url=@image, amenities=@amenities, active=@active WHERE id=@id`
    ).run({ ...f, id });
    res.json({ roomType: parseRoomType(db.prepare('SELECT * FROM room_types WHERE id = ?').get(id)) });
  } catch (err) { next(err); }
});

// ---------- messages ----------
router.get('/messages', (req, res) => {
  res.json({ messages: db.prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT 300').all() });
});

router.patch('/messages/:id', (req, res) => {
  db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(req.body?.isRead ? 1 : 0, Number(req.params.id));
  res.json({ ok: true });
});

// Availability checker for walk-ins
router.get('/availability', (req, res, next) => {
  try {
    const { checkIn, checkOut } = req.query;
    if (!isValidDate(checkIn) || !isValidDate(checkOut) || checkOut <= checkIn) {
      throw new B.BookingError('Choose valid dates.');
    }
    const rows = db.prepare('SELECT id, name, price_per_night, capacity FROM room_types WHERE active = 1 ORDER BY price_per_night').all()
      .map((r) => ({ ...r, available: roomsAvailable(r.id, checkIn, checkOut) }));
    res.json({ roomTypes: rows });
  } catch (err) { next(err); }
});

module.exports = router;
