// Core booking logic shared by public and admin routes.
const config = require('./config');
const {
  db, isValidDate, todayLocal, nightsBetween, newReference, roomsAvailable, parseRoomType, holdsInventory,
} = require('./db');
const mailer = require('./mailer');

const MAX_NIGHTS = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class BookingError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

// Compare phone numbers by their last 10 digits, so 0803... and +234803... match.
const phoneKey = (p) => String(p || '').replace(/\D/g, '').slice(-10);

/**
 * Pay-at-hotel bookings hold rooms with no money down, so limit how many one guest
 * (by email or phone) can have open at once, and how many rooms each can take.
 */
function checkPayAtHotelLimits({ email, phone, rooms }) {
  const { payAtHotelMaxRooms, payAtHotelMaxActive } = config.limits;
  if (rooms > payAtHotelMaxRooms) {
    throw new BookingError(
      `To reserve more than ${payAtHotelMaxRooms} rooms without paying online, please pay now or contact us on WhatsApp.`
    );
  }
  const open = db.prepare(
    `SELECT guest_email, guest_phone FROM bookings
     WHERE source = 'online' AND payment_method = 'pay_at_hotel' AND payment_status = 'unpaid'
       AND status = 'confirmed' AND check_out > ?`
  ).all(todayLocal());
  const key = phoneKey(phone);
  const mine = open.filter((b) => b.guest_email === email || (key && phoneKey(b.guest_phone) === key)).length;
  if (mine >= payAtHotelMaxActive) {
    throw new BookingError(
      `You already have ${mine} unpaid reservations with us. Please pay online for this one, or contact us on WhatsApp.`,
      409
    );
  }
}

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
    if (online && method === 'pay_at_hotel') checkPayAtHotelLimits({ email, phone, rooms });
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

// Every Paystack reference we create is "<booking reference>-<6 hex chars>".
const PS_REF_RE = /^(HB-[A-Z0-9]{8})-[0-9a-f]{6}$/;

function getBookingByPaystackRef(psRef) {
  const ref = String(psRef || '');
  const row = db.prepare('SELECT id FROM bookings WHERE paystack_reference = ?').get(ref);
  if (row) return getBookingById(row.id);
  // An older checkout for the same booking: the guest retried payment (which stored a
  // new reference) but then paid in the first checkout. The callers still verify this
  // exact reference with Paystack, so this only finds the booking; it proves nothing.
  const m = PS_REF_RE.exec(ref);
  return m ? getBookingByRef(m[1]) : null;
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
 *
 * If the booking no longer holds its rooms (the hold ran out, or it was cancelled) the
 * rooms are re-checked first. When they have been taken in the meantime, the payment is
 * recorded but the booking is NOT confirmed, and the hotel is alerted to refund or rebook.
 *
 * Returns the updated booking.
 */
function applyPayment(booking, payment) {
  if (payment.status !== 'success') throw new BookingError('Payment was not successful.', 402);
  if (payment.currency && payment.currency !== config.hotel.currency) throw new BookingError('Payment currency mismatch.', 400);
  if (Number(payment.amount) < booking.total_amount) throw new BookingError('Amount paid is less than the booking total.', 400);

  const outcome = db.transaction(() => {
    const b = getBookingById(booking.id); // fresh copy inside the transaction
    if (b.payment_status === 'paid') return null;

    let status = b.status === 'pending_payment' ? 'confirmed' : b.status;
    let note = '';
    let kind = 'confirmed';
    const late = ['pending_payment', 'expired', 'cancelled'].includes(b.status) && !holdsInventory(b);
    if (late) {
      const was = b.status === 'pending_payment' ? 'past its payment hold' : b.status;
      if (roomsAvailable(b.room_type_id, b.check_in, b.check_out, b.id) >= b.rooms) {
        status = 'confirmed';
        note = `Payment arrived after the booking was ${was}; rooms were still free, so it was confirmed.`;
      } else {
        status = 'expired';
        kind = 'needs_attention';
        note = `PAID BUT NOT CONFIRMED: payment arrived after the booking was ${was} and the rooms had been taken. Refund the guest or offer another room.`;
      }
    } else if (!['confirmed', 'checked_in'].includes(status)) {
      kind = 'paid_only'; // e.g. checked_out: just record the payment
    }

    db.prepare(
      `UPDATE bookings SET payment_status = 'paid', paid_at = ?, status = ?, hold_expires_at = NULL,
         admin_notes = TRIM(admin_notes || ' ' || ?), updated_at = datetime('now')
       WHERE id = ?`
    ).run(payment.paid_at || new Date().toISOString(), status, note, b.id);
    return kind;
  })();

  const updated = getBookingById(booking.id);
  if (outcome === 'confirmed') mailer.sendBookingConfirmation(updated);
  if (outcome === 'needs_attention') mailer.sendPaymentNeedsAttention(updated);
  return updated;
}

module.exports = {
  BookingError, createBooking, getBookingById, getBookingByRef, getBookingByPaystackRef,
  publicView, applyPayment, validateStay, EMAIL_RE, clean,
};
