// Core booking logic shared by public and admin routes.
const config = require('./config');
const {
  db, isValidDate, todayLocal, nightsBetween, newReference, roomsAvailable, parseRoomType,
} = require('./db');
const mailer = require('./mailer');

const MAX_NIGHTS = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class BookingError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

function validateStay({ checkIn, checkOut }, { allowPast = false } = {}) {
  if (!isValidDate(checkIn) || !isValidDate(checkOut)) throw new BookingError('Please choose valid check-in and check-out dates.');
  if (!allowPast && checkIn < todayLocal()) throw new BookingError('Check-in date cannot be in the past.');
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) throw new BookingError('Check-out must be at least one day after check-in.');
  if (nights > MAX_NIGHTS) throw new BookingError(`Stays longer than ${MAX_NIGHTS} nights: please contact us directly.`);
  return nights;
}

/**
 * Create a booking atomically (availability check + insert in one transaction).
 * paymentMethod: 'paystack' (holds room until paid) | 'pay_at_hotel' | admin methods.
 */
function createBooking(input, { source = 'online' } = {}) {
  const roomTypeId = Number(input.roomTypeId);
  const rooms = Math.max(1, Math.min(10, parseInt(input.rooms, 10) || 1));
  const guests = Math.max(1, Math.min(40, parseInt(input.guests, 10) || 1));
  const name = clean(input.name, 120);
  const email = clean(input.email, 160).toLowerCase();
  const phone = clean(input.phone, 40);
  const requests = clean(input.specialRequests, 1000);
  const method = clean(input.paymentMethod, 20);

  const nights = validateStay(input, { allowPast: source === 'walk_in' });
  if (!name) throw new BookingError('Please enter your full name.');
  if (!EMAIL_RE.test(email)) throw new BookingError('Please enter a valid email address.');
  if (phone.replace(/\D/g, '').length < 7) throw new BookingError('Please enter a valid phone / WhatsApp number.');

  const online = source === 'online';
  const allowed = online
    ? ['paystack', ...(config.allowPayAtHotel ? ['pay_at_hotel'] : [])]
    : ['cash', 'transfer', 'pos', 'pay_at_hotel', 'paystack'];
  if (!allowed.includes(method)) throw new BookingError('Please choose a payment option.');

  const tx = db.transaction(() => {
    const type = parseRoomType(db.prepare('SELECT * FROM room_types WHERE id = ?').get(roomTypeId));
    if (!type || (!type.active && online)) throw new BookingError('That room type is not available.', 404);
    if (guests > type.capacity * rooms) {
      throw new BookingError(`${type.name} sleeps up to ${type.capacity} guests per room. Add another room or choose a larger room.`);
    }
    const free = roomsAvailable(type.id, input.checkIn, input.checkOut);
    if (free < rooms) {
      throw new BookingError(
        free === 0
          ? `Sorry, ${type.name} is fully booked for those dates.`
          : `Only ${free} ${type.name}${free > 1 ? 's are' : ' is'} left for those dates.`,
        409
      );
    }

    const total = type.price_per_night * nights * rooms;
    const holdUntil = new Date(Date.now() + config.holdMinutes * 60000).toISOString().replace('T', ' ').slice(0, 19);
    const paidNow = !online && ['cash', 'transfer', 'pos'].includes(method) && input.markPaid !== false;
    const status = method === 'paystack' && online ? 'pending_payment' : 'confirmed';

    let reference;
    do { reference = newReference(); } while (db.prepare('SELECT 1 FROM bookings WHERE reference = ?').get(reference));

    const info = db.prepare(
      `INSERT INTO bookings (reference, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out,
         nights, guests, rooms, total_amount, special_requests, status, payment_status, payment_method,
         paid_at, hold_expires_at, source)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      reference, type.id, name, email, phone, input.checkIn, input.checkOut, nights, guests, rooms, total,
      requests, status, paidNow ? 'paid' : 'unpaid', method,
      paidNow ? new Date().toISOString() : null,
      status === 'pending_payment' ? holdUntil : null,
      source
    );
    return info.lastInsertRowid;
  });

  const booking = getBookingById(tx());
  if (booking.status === 'confirmed' && booking.source === 'online') mailer.sendBookingConfirmation(booking);
  return booking;
}

function getBookingById(id) {
  return db.prepare(
    `SELECT b.*, r.name AS room_name, r.image_url AS room_image
     FROM bookings b JOIN room_types r ON r.id = b.room_type_id WHERE b.id = ?`
  ).get(id);
}

function getBookingByRef(reference) {
  const row = db.prepare('SELECT id FROM bookings WHERE reference = ?').get(String(reference || '').toUpperCase().trim());
  return row ? getBookingById(row.id) : null;
}

function getBookingByPaystackRef(psRef) {
  const row = db.prepare('SELECT id FROM bookings WHERE paystack_reference = ?').get(String(psRef || ''));
  return row ? getBookingById(row.id) : null;
}

/** Fields safe to show to the guest. */
function publicView(b) {
  if (!b) return null;
  return {
    reference: b.reference,
    roomName: b.room_name,
    roomImage: b.room_image,
    guestName: b.guest_name,
    guestEmail: b.guest_email,
    guestPhone: b.guest_phone,
    checkIn: b.check_in,
    checkOut: b.check_out,
    nights: b.nights,
    guests: b.guests,
    rooms: b.rooms,
    totalAmount: b.total_amount,
    specialRequests: b.special_requests,
    status: b.status,
    paymentStatus: b.payment_status,
    paymentMethod: b.payment_method,
    holdExpiresAt: b.hold_expires_at ? b.hold_expires_at.replace(' ', 'T') + 'Z' : null,
    createdAt: b.created_at,
  };
}

/**
 * Apply a verified successful payment to a booking. Idempotent.
 * Returns the updated booking.
 */
function applyPayment(booking, payment) {
  if (payment.status !== 'success') throw new BookingError('Payment was not successful.', 402);
  if (payment.currency && payment.currency !== config.hotel.currency) throw new BookingError('Payment currency mismatch.', 400);
  if (Number(payment.amount) < booking.total_amount) throw new BookingError('Amount paid is less than the booking total.', 400);

  const note = booking.status === 'expired' || booking.status === 'cancelled'
    ? `Payment received after booking was ${booking.status}; please check room availability. `
    : '';
  const changed = db.prepare(
    `UPDATE bookings SET payment_status = 'paid', paid_at = ?,
       status = CASE WHEN status IN ('pending_payment','expired','cancelled') THEN 'confirmed' ELSE status END,
       hold_expires_at = NULL, admin_notes = admin_notes || ?, updated_at = datetime('now')
     WHERE id = ? AND payment_status != 'paid'`
  ).run(payment.paid_at || new Date().toISOString(), note, booking.id).changes;

  const updated = getBookingById(booking.id);
  if (changed) mailer.sendBookingConfirmation(updated);
  return updated;
}

module.exports = {
  BookingError, createBooking, getBookingById, getBookingByRef, getBookingByPaystackRef,
  publicView, applyPayment, validateStay, EMAIL_RE, clean,
};
