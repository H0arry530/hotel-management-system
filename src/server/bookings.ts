import crypto from 'node:crypto';
import type { BookingSource, BookingStatus, PaymentMethod } from '../shared/constants.js';
import { nightsBetween, todayIn } from '../shared/dates.js';
import type { BookingRequest, BookingUpdate } from '../shared/schemas.js';
import type { Config } from './config.js';
import { toSqlTime, type BookingWithRoom, type DB, type RoomTypeRow } from './db.js';
import { AppError } from './errors.js';
import type { Inventory } from './inventory.js';
import type { Mailer } from './mailer.js';
import type { PaymentGateway, VerifiedPayment } from './payments.js';

export interface BookingServiceDeps {
  db: DB;
  config: Config;
  inventory: Inventory;
  mailer: Mailer;
  payments: PaymentGateway;
  now: () => Date;
}

export interface CreateOptions {
  source: BookingSource;
  /** Walk-ins paid in cash/POS/transfer are marked paid unless this is false. */
  markPaid?: boolean;
}

const ONLINE_METHODS: readonly PaymentMethod[] = ['paystack', 'pay_at_hotel'];
const DESK_METHODS: readonly PaymentMethod[] = ['cash', 'transfer', 'pos', 'pay_at_hotel', 'paystack'];
const PAID_AT_DESK: readonly PaymentMethod[] = ['cash', 'transfer', 'pos'];

// Every Paystack reference we create is "<booking reference>-<6 hex chars>".
const PS_REF_RE = /^(HB-[A-Z0-9]{8})-[0-9a-f]{6}$/;
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion (32 chars: no modulo bias)

export function newReference(): string {
  let s = '';
  for (const b of crypto.randomBytes(8)) s += REF_ALPHABET[b % REF_ALPHABET.length];
  return `HB-${s}`;
}

/** Compare phone numbers by their last 10 digits, so 0803... and +234803... match. */
const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-10);

export type BookingService = ReturnType<typeof createBookingService>;

export function createBookingService({ db, config, inventory, mailer, payments, now }: BookingServiceDeps) {
  const today = () => todayIn(config.hotel.timezone, now());
  const holdUntil = () => toSqlTime(new Date(now().getTime() + config.holdMinutes * 60_000));

  const selectWithRoom = `SELECT b.*, r.name AS room_name, r.image_url AS room_image
     FROM bookings b JOIN room_types r ON r.id = b.room_type_id`;

  function getById(id: number): BookingWithRoom | undefined {
    return db.prepare<[number], BookingWithRoom>(`${selectWithRoom} WHERE b.id = ?`).get(id);
  }

  function getByRef(reference: string): BookingWithRoom | undefined {
    return db
      .prepare<[string], BookingWithRoom>(`${selectWithRoom} WHERE b.reference = ?`)
      .get(reference.toUpperCase().trim());
  }

  /** Mustn't-be-missing lookup, for rows we just wrote. */
  function mustGet(id: number): BookingWithRoom {
    const b = getById(id);
    if (!b) throw new Error(`Booking ${id} vanished`);
    return b;
  }

  /**
   * Finds the booking a Paystack reference belongs to. Also finds it from an older checkout
   * (the guest retried payment, which stored a new reference, but then paid in the first one).
   * Callers still verify this exact reference with Paystack, so finding the booking proves nothing.
   */
  function getByPaystackRef(psRef: string): BookingWithRoom | undefined {
    const row = db.prepare<[string], { id: number }>('SELECT id FROM bookings WHERE paystack_reference = ?').get(psRef);
    if (row) return getById(row.id);
    const match = PS_REF_RE.exec(psRef);
    return match?.[1] ? getByRef(match[1]) : undefined;
  }

  /**
   * Pay-at-hotel bookings hold rooms with no money down, so limit how many one guest
   * (by email or phone) can have open at once, and how many rooms each can take.
   */
  function checkPayAtHotelLimits(email: string, phone: string, rooms: number) {
    const { payAtHotelMaxRooms, payAtHotelMaxActive } = config.limits;
    if (rooms > payAtHotelMaxRooms) {
      throw new AppError(
        `To reserve more than ${payAtHotelMaxRooms} rooms without paying online, please pay now or contact us on WhatsApp.`,
      );
    }
    const open = db
      .prepare<[string], { guest_email: string; guest_phone: string }>(
        `SELECT guest_email, guest_phone FROM bookings
         WHERE source = 'online' AND payment_method = 'pay_at_hotel' AND payment_status = 'unpaid'
           AND status = 'confirmed' AND check_out > ?`,
      )
      .all(today());
    const key = phoneKey(phone);
    const mine = open.filter((b) => b.guest_email === email || (key !== '' && phoneKey(b.guest_phone) === key)).length;
    if (mine >= payAtHotelMaxActive) {
      throw new AppError(
        `You already have ${mine} unpaid reservations with us. Please pay online for this one, or contact us on WhatsApp.`,
        409,
      );
    }
  }

  /** Creates a booking, checking availability and inserting in one transaction. */
  function create(input: BookingRequest, { source, markPaid = true }: CreateOptions): BookingWithRoom {
    const online = source === 'online';
    if (online && input.checkIn < today()) throw new AppError('Check-in date cannot be in the past.');

    const allowed = online
      ? ONLINE_METHODS.filter((m) => m !== 'pay_at_hotel' || config.allowPayAtHotel)
      : DESK_METHODS;
    if (!allowed.includes(input.paymentMethod)) throw new AppError('Please choose a payment option.');

    const nights = nightsBetween(input.checkIn, input.checkOut);

    const id = db.transaction(() => {
      if (online && input.paymentMethod === 'pay_at_hotel')
        checkPayAtHotelLimits(input.email, input.phone, input.rooms);

      const type = db.prepare<[number], RoomTypeRow>('SELECT * FROM room_types WHERE id = ?').get(input.roomTypeId);
      if (!type || (online && type.active !== 1)) throw new AppError('That room type is not available.', 404);
      if (input.guests > type.capacity * input.rooms) {
        throw new AppError(
          `${type.name} sleeps up to ${type.capacity} guests per room. Add another room or choose a larger room.`,
        );
      }
      const free = inventory.roomsAvailable(type.id, input.checkIn, input.checkOut);
      if (free < input.rooms) {
        throw new AppError(
          free === 0
            ? `Sorry, ${type.name} is fully booked for those dates.`
            : `Only ${free} ${type.name}${free > 1 ? 's are' : ' is'} left for those dates.`,
          409,
        );
      }

      const paidNow = !online && PAID_AT_DESK.includes(input.paymentMethod) && markPaid;
      const status: BookingStatus = online && input.paymentMethod === 'paystack' ? 'pending_payment' : 'confirmed';
      const exists = db.prepare<[string]>('SELECT 1 FROM bookings WHERE reference = ?');
      let reference = newReference();
      while (exists.get(reference)) reference = newReference();

      return Number(
        db
          .prepare(
            `INSERT INTO bookings (reference, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out,
               nights, guests, rooms, total_amount, special_requests, status, payment_status, payment_method,
               paid_at, hold_expires_at, source)
             VALUES (@reference, @roomTypeId, @name, @email, @phone, @checkIn, @checkOut, @nights, @guests, @rooms,
               @total, @requests, @status, @paymentStatus, @method, @paidAt, @holdExpiresAt, @source)`,
          )
          .run({
            reference,
            roomTypeId: type.id,
            name: input.name,
            email: input.email,
            phone: input.phone,
            checkIn: input.checkIn,
            checkOut: input.checkOut,
            nights,
            guests: input.guests,
            rooms: input.rooms,
            total: type.price_per_night * nights * input.rooms,
            requests: input.specialRequests,
            status,
            paymentStatus: paidNow ? 'paid' : 'unpaid',
            method: input.paymentMethod,
            paidAt: paidNow ? now().toISOString() : null,
            holdExpiresAt: status === 'pending_payment' ? holdUntil() : null,
            source,
          }).lastInsertRowid,
      );
    })();

    const booking = mustGet(id);
    if (booking.status === 'confirmed' && online) void mailer.bookingConfirmed(booking);
    return booking;
  }

  /** Opens a payment page for an unpaid booking. Returns where to send the guest. */
  async function startPayment(b: BookingWithRoom): Promise<string> {
    const psRef = `${b.reference}-${crypto.randomBytes(3).toString('hex')}`;
    db.prepare(`UPDATE bookings SET paystack_reference = ?, updated_at = datetime('now') WHERE id = ?`).run(
      psRef,
      b.id,
    );
    const { authorizationUrl } = await payments.initialize({
      email: b.guest_email,
      amount: b.total_amount,
      reference: psRef,
      callbackUrl: `${config.baseUrl}/booking`,
      metadata: {
        booking_reference: b.reference,
        custom_fields: [
          { display_name: 'Booking', variable_name: 'booking_reference', value: b.reference },
          { display_name: 'Room', variable_name: 'room', value: b.room_name },
        ],
      },
    });
    return authorizationUrl;
  }

  /** Lets a guest try paying again; renews the hold if the room is still free. */
  async function retryPayment(booking: BookingWithRoom): Promise<string> {
    const b = mustGet(booking.id); // the caller's copy may be stale
    if (b.payment_status === 'paid') throw new AppError('This booking is already paid.');
    if (b.status === 'cancelled' || b.status === 'expired' || b.status === 'checked_out') {
      throw new AppError('This booking is no longer active. Please make a new booking.');
    }
    if (b.status === 'pending_payment') {
      if (
        !inventory.holdsInventory(b) &&
        inventory.roomsAvailable(b.room_type_id, b.check_in, b.check_out, b.id) < b.rooms
      ) {
        db.prepare(`UPDATE bookings SET status = 'expired', updated_at = datetime('now') WHERE id = ?`).run(b.id);
        throw new AppError('Sorry, the room was taken while payment was pending. Please book again.', 409);
      }
      db.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id = ?').run(holdUntil(), b.id);
    }
    return startPayment(mustGet(b.id));
  }

  /**
   * Applies a payment the provider has confirmed. Idempotent.
   *
   * If the booking no longer holds its rooms (the hold ran out, or it was cancelled) the rooms
   * are re-checked first. When they were taken in the meantime, the payment is recorded but the
   * booking is NOT confirmed, and the guest and hotel are emailed so it can be refunded or rebooked.
   */
  function applyPayment(booking: BookingWithRoom, payment: VerifiedPayment): BookingWithRoom {
    if (payment.status !== 'success') throw new AppError('Payment was not successful.', 402);
    if (payment.currency !== config.hotel.currency) throw new AppError('Payment currency mismatch.');
    if (payment.amount < booking.total_amount) throw new AppError('Amount paid is less than the booking total.');

    const outcome = db.transaction((): 'confirmed' | 'needs_attention' | 'paid_only' | null => {
      const b = mustGet(booking.id); // fresh copy inside the transaction
      if (b.payment_status === 'paid') return null;

      let status: BookingStatus = b.status === 'pending_payment' ? 'confirmed' : b.status;
      let note = '';
      let kind: 'confirmed' | 'needs_attention' | 'paid_only' = 'confirmed';
      const late = ['pending_payment', 'expired', 'cancelled'].includes(b.status) && !inventory.holdsInventory(b);
      if (late) {
        const was = b.status === 'pending_payment' ? 'past its payment hold' : b.status;
        if (inventory.roomsAvailable(b.room_type_id, b.check_in, b.check_out, b.id) >= b.rooms) {
          status = 'confirmed';
          note = `Payment arrived after the booking was ${was}; rooms were still free, so it was confirmed.`;
        } else {
          status = 'expired';
          kind = 'needs_attention';
          note = `PAID BUT NOT CONFIRMED: payment arrived after the booking was ${was} and the rooms had been taken. Refund the guest or offer another room.`;
        }
      } else if (status !== 'confirmed' && status !== 'checked_in') {
        kind = 'paid_only'; // e.g. checked out: just record the payment
      }

      db.prepare(
        `UPDATE bookings SET payment_status = 'paid', paid_at = ?, status = ?, hold_expires_at = NULL,
           admin_notes = TRIM(admin_notes || ' ' || ?), updated_at = datetime('now')
         WHERE id = ?`,
      ).run(payment.paidAt ?? now().toISOString(), status, note, b.id);
      return kind;
    })();

    const updated = mustGet(booking.id);
    if (outcome === 'confirmed') void mailer.bookingConfirmed(updated);
    if (outcome === 'needs_attention') void mailer.paymentNeedsAttention(updated);
    return updated;
  }

  /** Front-desk changes to a booking's status, payment and notes. */
  function update(id: number, patch: BookingUpdate): BookingWithRoom {
    const b = getById(id);
    if (!b) throw new AppError('Booking not found.', 404);
    const { status, paymentStatus, paymentMethod, adminNotes } = patch;

    // "Awaiting payment" only comes from online checkout, which sets a hold expiry. Set by
    // hand it would have no expiry, so it would never release or count its rooms.
    if (status === 'pending_payment' && b.status !== 'pending_payment') {
      throw new AppError('A booking cannot be set back to "Awaiting payment". Leave it confirmed and unpaid instead.');
    }
    // Making a booking active again (restoring a cancelled one, confirming one whose hold ran
    // out, undoing a check-out) must not overbook.
    if ((status === 'confirmed' || status === 'checked_in') && !inventory.holdsInventory(b)) {
      if (inventory.roomsAvailable(b.room_type_id, b.check_in, b.check_out, b.id) < b.rooms) {
        throw new AppError('Not enough rooms free for these dates to restore this booking.', 409);
      }
    }

    db.prepare(
      `UPDATE bookings SET
         status = COALESCE(@status, status),
         payment_status = COALESCE(@paymentStatus, payment_status),
         payment_method = COALESCE(@paymentMethod, payment_method),
         paid_at = CASE WHEN @paymentStatus = 'paid' AND paid_at IS NULL THEN @now ELSE paid_at END,
         hold_expires_at = CASE WHEN COALESCE(@status, status) != 'pending_payment' THEN NULL ELSE hold_expires_at END,
         admin_notes = COALESCE(@adminNotes, admin_notes),
         updated_at = datetime('now')
       WHERE id = @id`,
    ).run({
      id,
      status: status ?? null,
      paymentStatus: paymentStatus ?? null,
      paymentMethod: paymentMethod ?? null,
      adminNotes: adminNotes ?? null,
      now: now().toISOString(),
    });
    return mustGet(id);
  }

  return { getById, getByRef, getByPaystackRef, create, startPayment, retryPayment, applyPayment, update };
}
