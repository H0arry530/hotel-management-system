const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const { db, roomsAvailable, parseRoomType, nightsBetween, sqlNow } = require('../db');
const { createLimiter } = require('../ratelimit');
const paystack = require('../paystack');
const mailer = require('../mailer');
const B = require('../bookings');

const router = express.Router();

// New online bookings per IP (on top of the general form limit in server.js)
const bookingLimiter = createLimiter({ windowMs: 60 * 60 * 1000, max: config.limits.bookingsPerIpPerHour });

const sameEmail = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Public site settings
router.get('/config', (req, res) => {
  res.json({
    hotel: config.hotel,
    allowPayAtHotel: config.allowPayAtHotel,
    holdMinutes: config.holdMinutes,
    paymentSimulator: config.paymentSimulator,
    demo: config.demo,
    demoLogin: config.demoLogin,
  });
});

// List rooms, with availability when dates are given
router.get('/rooms', (req, res, next) => {
  try {
    const { checkIn, checkOut } = req.query;
    const guests = parseInt(req.query.guests, 10) || 1;
    const hasDates = Boolean(checkIn && checkOut);
    const nights = hasDates ? B.validateStay({ checkIn, checkOut }) : null;

    const rooms = db.prepare('SELECT * FROM room_types WHERE active = 1 ORDER BY price_per_night').all()
      .map(parseRoomType)
      .map((r) => {
        const available = hasDates ? roomsAvailable(r.id, checkIn, checkOut) : null;
        const roomsNeeded = Math.ceil(guests / r.capacity);
        return {
          id: r.id,
          name: r.name,
          description: r.description,
          pricePerNight: r.price_per_night,
          capacity: r.capacity,
          imageUrl: r.image_url,
          amenities: r.amenities,
          available,
          roomsNeeded,
          canBook: !hasDates || available >= roomsNeeded,
          totalForStay: hasDates ? r.price_per_night * nights * roomsNeeded : null,
        };
      });
    res.json({ nights, rooms });
  } catch (err) { next(err); }
});

async function startPaystack(booking) {
  const psRef = `${booking.reference}-${crypto.randomBytes(3).toString('hex')}`;
  db.prepare(`UPDATE bookings SET paystack_reference = ?, updated_at = datetime('now') WHERE id = ?`).run(psRef, booking.id);
  const data = await paystack.initialize({
    email: booking.guest_email,
    amount: booking.total_amount,
    reference: psRef,
    callbackUrl: `${config.baseUrl}/booking.html`,
    metadata: {
      booking_reference: booking.reference,
      custom_fields: [
        { display_name: 'Booking', variable_name: 'booking_reference', value: booking.reference },
        { display_name: 'Room', variable_name: 'room', value: booking.room_name },
      ],
    },
  });
  return data.authorization_url;
}

// Create a booking
router.post('/bookings', async (req, res, next) => {
  try {
    if (bookingLimiter.hit(req.ip)) {
      return res.status(429).json({ error: 'You have made several bookings in a short time. Please contact us on WhatsApp to book more.' });
    }
    const booking = B.createBooking(req.body || {}, { source: 'online' });
    let paymentUrl = null;
    if (booking.payment_method === 'paystack') {
      try {
        paymentUrl = await startPaystack(booking);
      } catch (err) {
        // Keep the hold so the guest can retry from the booking page.
        console.error('Paystack init failed:', err.message);
      }
    }
    res.status(201).json({ booking: B.publicView(booking), paymentUrl });
  } catch (err) { next(err); }
});

// Look up a booking (reference + email)
router.get('/bookings/:ref', (req, res) => {
  const b = B.getBookingByRef(req.params.ref);
  if (!b || !sameEmail(b.guest_email, req.query.email)) {
    return res.status(404).json({ error: 'No booking found with that reference and email.' });
  }
  res.json({ booking: B.publicView(b) });
});

// Retry / start payment for an unpaid booking
router.post('/bookings/:ref/pay', async (req, res, next) => {
  try {
    const b = B.getBookingByRef(req.params.ref);
    if (!b || !sameEmail(b.guest_email, req.body?.email)) return res.status(404).json({ error: 'Booking not found.' });
    if (b.payment_status === 'paid') return res.status(400).json({ error: 'This booking is already paid.' });
    if (['cancelled', 'expired', 'checked_out'].includes(b.status)) {
      return res.status(400).json({ error: 'This booking is no longer active. Please make a new booking.' });
    }
    if (b.status === 'pending_payment' && b.hold_expires_at && b.hold_expires_at <= sqlNow()) {
      // Re-check availability before extending the hold
      const free = roomsAvailable(b.room_type_id, b.check_in, b.check_out, b.id);
      if (free < b.rooms) {
        db.prepare(`UPDATE bookings SET status='expired', updated_at=datetime('now') WHERE id=?`).run(b.id);
        return res.status(409).json({ error: 'Sorry, the room was taken while payment was pending. Please book again.' });
      }
    }
    if (b.status === 'pending_payment') {
      const holdUntil = new Date(Date.now() + config.holdMinutes * 60000).toISOString().replace('T', ' ').slice(0, 19);
      db.prepare(`UPDATE bookings SET hold_expires_at = ? WHERE id = ?`).run(holdUntil, b.id);
    }
    const paymentUrl = await startPaystack(b);
    res.json({ paymentUrl });
  } catch (err) { next(err); }
});

// Verify payment after Paystack redirects back (?reference=...)
router.get('/payments/verify', async (req, res, next) => {
  try {
    const psRef = String(req.query.reference || '');
    const b = B.getBookingByPaystackRef(psRef);
    if (!b) return res.status(404).json({ error: 'Payment reference not recognised.' });
    if (b.payment_status === 'paid') return res.json({ booking: B.publicView(b) });
    const payment = await paystack.verify(psRef, { simulatedAmount: b.total_amount });
    if (payment.status !== 'success') {
      return res.status(402).json({ error: `Payment ${payment.status || 'not completed'}.`, booking: B.publicView(b) });
    }
    const updated = B.applyPayment(b, payment);
    res.json({ booking: B.publicView(updated) });
  } catch (err) { next(err); }
});

// Paystack webhook (set this URL in your Paystack dashboard: <BASE_URL>/api/payments/webhook)
// Replies 200 only once the payment is recorded; on a temporary failure it replies 500
// so Paystack retries later. applyPayment is idempotent, so retries are safe.
router.post('/payments/webhook', async (req, res) => {
  if (!paystack.isValidWebhook(req.rawBody, req.headers['x-paystack-signature'])) return res.sendStatus(401);
  const event = req.body;
  if (event?.event !== 'charge.success') return res.sendStatus(200);
  try {
    const b = B.getBookingByPaystackRef(event.data?.reference);
    if (!b) {
      console.error(`Webhook: no booking for Paystack reference ${event.data?.reference}`);
      return res.sendStatus(200);
    }
    if (b.payment_status === 'paid') return res.sendStatus(200);
    // Re-verify with Paystack rather than trusting the payload alone
    const payment = await paystack.verify(event.data.reference);
    if (payment.status === 'success') B.applyPayment(b, payment);
    res.sendStatus(200);
  } catch (err) {
    if (err instanceof B.BookingError) {
      // Permanent problem (e.g. amount or currency mismatch): retrying will not help.
      console.error(`Webhook: payment ${event.data?.reference} rejected: ${err.message}`);
      return res.sendStatus(200);
    }
    console.error('Webhook processing error (Paystack will retry):', err.message);
    res.sendStatus(500);
  }
});

// Contact form
router.post('/contact', (req, res) => {
  const name = B.clean(req.body?.name, 120);
  const email = B.clean(req.body?.email, 160);
  const phone = B.clean(req.body?.phone, 40);
  const message = B.clean(req.body?.message, 3000);
  if (!name || !B.EMAIL_RE.test(email) || message.length < 5) {
    return res.status(400).json({ error: 'Please enter your name, a valid email and a message.' });
  }
  db.prepare('INSERT INTO messages (name, email, phone, message) VALUES (?,?,?,?)').run(name, email, phone, message);
  mailer.sendContactNotification({ name, email, phone, message });
  res.status(201).json({ ok: true });
});

// Quick price quote (used by booking form)
router.get('/quote', (req, res, next) => {
  try {
    const { checkIn, checkOut } = req.query;
    const nights = B.validateStay({ checkIn, checkOut });
    const r = db.prepare('SELECT * FROM room_types WHERE id = ? AND active = 1').get(Number(req.query.roomTypeId));
    if (!r) return res.status(404).json({ error: 'Room not found.' });
    const rooms = Math.max(1, parseInt(req.query.rooms, 10) || 1);
    res.json({
      nights: nightsBetween(checkIn, checkOut),
      available: roomsAvailable(r.id, checkIn, checkOut),
      total: r.price_per_night * nights * rooms,
    });
  } catch (err) { next(err); }
});

module.exports = router;
