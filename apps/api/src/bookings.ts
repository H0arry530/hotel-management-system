import crypto from 'node:crypto';
import {
  HOUSEKEEPING_LABELS,
  nightsBetween,
  READY_STATUSES,
  STATUS_LABELS,
  todayIn,
  type BookingRequest,
  type BookingSource,
  type BookingStatus,
  type BookingUpdate,
  type HousekeepingStatus,
  type PaymentMethod,
} from '@grandhaven/shared';
import type { Config } from './config.js';
import type { BookingWithRoom, Db, RoomRow, RoomTypeRow } from './db.js';
import { AppError } from './errors.js';
import type { Inventory } from './inventory.js';
import type { Mailer } from './mailer.js';
import type { PaymentGateway, VerifiedPayment } from './payments.js';

export interface BookingServiceDeps {
  db: Db;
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

/** Booking columns plus room type name/image and the rooms given at check-in ("id:number,..."). */
export const BOOKING_SELECT = `SELECT b.*, r.name AS room_name, r.image_url AS room_image,
  (SELECT string_agg(rm.id || ':' || rm.number, ',') FROM booking_rooms br JOIN rooms rm ON rm.id = br.room_id
   WHERE br.booking_id = b.id) AS assigned_rooms`;

/** Compare phone numbers by their last 10 digits, so 0803... and +234803... match. */
const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-10);

export type BookingService = ReturnType<typeof createBookingService>;

export function createBookingService({ db, config, inventory, mailer, payments, now }: BookingServiceDeps) {
  const today = () => todayIn(config.hotel.timezone, now());
  const holdUntil = () => new Date(now().getTime() + config.holdMinutes * 60_000);
  const selectWithRoom = `${BOOKING_SELECT} FROM bookings b JOIN room_types r ON r.id = b.room_type_id`;

  const getById = (id: number, q: Db = db) => q.one<BookingWithRoom>(`${selectWithRoom} WHERE b.id = $1`, [id]);

  const getByRef = (reference: string) =>
    db.one<BookingWithRoom>(`${selectWithRoom} WHERE b.reference = $1`, [reference.toUpperCase().trim()]);

  /** Mustn't-be-missing lookup, for rows we just wrote. */
  async function mustGet(id: number, q: Db = db): Promise<BookingWithRoom> {
    const b = await getById(id, q);
    if (!b) throw new Error(`Booking ${id} vanished`);
    return b;
  }

  /**
   * Finds the booking a Paystack reference belongs to. Also finds it from an older checkout
   * (the guest retried payment, which stored a new reference, but then paid in the first one).
   * Callers still verify this exact reference with Paystack, so finding the booking proves nothing.
   */
  async function getByPaystackRef(psRef: string): Promise<BookingWithRoom | undefined> {
    const row = await db.one<{ id: number }>('SELECT id FROM bookings WHERE paystack_reference = $1', [psRef]);
    if (row) return getById(row.id);
    const match = PS_REF_RE.exec(psRef);
    return match?.[1] ? getByRef(match[1]) : undefined;
  }

  /** Locks a room type's row so bookings for it are made one at a time, even across servers. */
  const lockRoomType = (q: Db, id: number) =>
    q.one<RoomTypeRow>('SELECT * FROM room_types WHERE id = $1 FOR UPDATE', [id]);

  /**
   * Pay-at-hotel bookings hold rooms with no money down, so limit how many one guest
   * (by email or phone) can have open at once, and how many rooms each can take.
   */
  async function checkPayAtHotelLimits(q: Db, email: string, phone: string, rooms: number) {
    const { payAtHotelMaxRooms, payAtHotelMaxActive } = config.limits;
    if (rooms > payAtHotelMaxRooms) {
      throw new AppError(
        `To reserve more than ${payAtHotelMaxRooms} rooms without paying online, please pay now or contact us on WhatsApp.`,
      );
    }
    const open = await q.query<{ guest_email: string; guest_phone: string }>(
      `SELECT guest_email, guest_phone FROM bookings
       WHERE source = 'online' AND payment_method = 'pay_at_hotel' AND payment_status = 'unpaid'
         AND status = 'confirmed' AND check_out > $1`,
      [today()],
    );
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
  async function create(input: BookingRequest, { source, markPaid = true }: CreateOptions): Promise<BookingWithRoom> {
    const online = source === 'online';
    if (online && input.checkIn < today()) throw new AppError('Check-in date cannot be in the past.');

    const allowed = online
      ? ONLINE_METHODS.filter((m) => m !== 'pay_at_hotel' || config.allowPayAtHotel)
      : DESK_METHODS;
    if (!allowed.includes(input.paymentMethod)) throw new AppError('Please choose a payment option.');

    const nights = nightsBetween(input.checkIn, input.checkOut);

    const id = await db.tx(async (tx) => {
      const type = await lockRoomType(tx, input.roomTypeId);
      if (!type || (online && !type.active)) throw new AppError('That room type is not available.', 404);
      if (online && input.paymentMethod === 'pay_at_hotel')
        await checkPayAtHotelLimits(tx, input.email, input.phone, input.rooms);
      if (input.guests > type.capacity * input.rooms) {
        throw new AppError(
          `${type.name} sleeps up to ${type.capacity} guests per room. Add another room or choose a larger room.`,
        );
      }
      const free = await inventory.roomsAvailable(tx, type.id, input.checkIn, input.checkOut);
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
      let reference = newReference();
      while (await tx.one('SELECT 1 FROM bookings WHERE reference = $1', [reference])) reference = newReference();

      const row = await tx.one<{ id: number }>(
        `INSERT INTO bookings (reference, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out,
           nights, guests, rooms, total_amount, special_requests, status, payment_status, payment_method,
           paid_at, hold_expires_at, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
         RETURNING id`,
        [
          reference,
          type.id,
          input.name,
          input.email,
          input.phone,
          input.checkIn,
          input.checkOut,
          nights,
          input.guests,
          input.rooms,
          type.price_per_night * nights * input.rooms,
          input.specialRequests,
          status,
          paidNow ? 'paid' : 'unpaid',
          input.paymentMethod,
          paidNow ? now() : null,
          status === 'pending_payment' ? holdUntil() : null,
          source,
        ],
      );
      return row!.id;
    });

    const booking = await mustGet(id);
    if (booking.status === 'confirmed' && online) void mailer.bookingConfirmed(booking);
    return booking;
  }

  /** Opens a payment page for an unpaid booking. Returns where to send the guest. */
  async function startPayment(b: BookingWithRoom): Promise<string> {
    const psRef = `${b.reference}-${crypto.randomBytes(3).toString('hex')}`;
    await db.run('UPDATE bookings SET paystack_reference = $1, updated_at = now() WHERE id = $2', [psRef, b.id]);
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
    const taken = await db.tx(async (tx) => {
      const b = await mustGet(booking.id, tx); // the caller's copy may be stale
      if (b.payment_status === 'paid') throw new AppError('This booking is already paid.');
      if (b.status === 'cancelled' || b.status === 'expired' || b.status === 'checked_out') {
        throw new AppError('This booking is no longer active. Please make a new booking.');
      }
      if (b.status !== 'pending_payment') return false;
      await lockRoomType(tx, b.room_type_id);
      if (
        !inventory.holdsInventory(b) &&
        (await inventory.roomsAvailable(tx, b.room_type_id, b.check_in, b.check_out, b.id)) < b.rooms
      ) {
        // Saved (not rolled back): the hold is over for good.
        await tx.run(`UPDATE bookings SET status = 'expired', updated_at = now() WHERE id = $1`, [b.id]);
        return true;
      }
      await tx.run('UPDATE bookings SET hold_expires_at = $1 WHERE id = $2', [holdUntil(), b.id]);
      return false;
    });
    if (taken) throw new AppError('Sorry, the room was taken while payment was pending. Please book again.', 409);
    return startPayment(await mustGet(booking.id));
  }

  /**
   * Applies a payment the provider has confirmed. Idempotent.
   *
   * If the booking no longer holds its rooms (the hold ran out, or it was cancelled) the rooms
   * are re-checked first. When they were taken in the meantime, the payment is recorded but the
   * booking is NOT confirmed, and the guest and hotel are emailed so it can be refunded or rebooked.
   */
  async function applyPayment(booking: BookingWithRoom, payment: VerifiedPayment): Promise<BookingWithRoom> {
    if (payment.status !== 'success') throw new AppError('Payment was not successful.', 402);
    if (payment.currency !== config.hotel.currency) throw new AppError('Payment currency mismatch.');
    if (payment.amount < booking.total_amount) throw new AppError('Amount paid is less than the booking total.');

    const outcome = await db.tx(async (tx): Promise<'confirmed' | 'needs_attention' | 'paid_only' | null> => {
      await lockRoomType(tx, booking.room_type_id);
      const b = await mustGet(booking.id, tx); // fresh copy inside the transaction
      if (b.payment_status === 'paid') return null;

      let status: BookingStatus = b.status === 'pending_payment' ? 'confirmed' : b.status;
      let note = '';
      let kind: 'confirmed' | 'needs_attention' | 'paid_only' = 'confirmed';
      const late = ['pending_payment', 'expired', 'cancelled'].includes(b.status) && !inventory.holdsInventory(b);
      if (late) {
        const was = b.status === 'pending_payment' ? 'past its payment hold' : b.status;
        if ((await inventory.roomsAvailable(tx, b.room_type_id, b.check_in, b.check_out, b.id)) >= b.rooms) {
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

      await tx.run(
        `UPDATE bookings SET payment_status = 'paid', paid_at = $1, status = $2, hold_expires_at = NULL,
           admin_notes = TRIM(admin_notes || ' ' || $3), updated_at = now()
         WHERE id = $4`,
        [payment.paidAt ? new Date(payment.paidAt) : now(), status, note, b.id],
      );
      return kind;
    });

    const updated = await mustGet(booking.id);
    if (outcome === 'confirmed') void mailer.bookingConfirmed(updated);
    if (outcome === 'needs_attention') void mailer.paymentNeedsAttention(updated);
    return updated;
  }

  /** Front-desk changes to a booking's status, payment and notes. */
  async function update(id: number, patch: BookingUpdate): Promise<BookingWithRoom> {
    const { status, paymentStatus, paymentMethod, adminNotes } = patch;
    await db.tx(async (tx) => {
      const found = await getById(id, tx);
      if (!found) throw new AppError('Booking not found.', 404);
      await lockRoomType(tx, found.room_type_id);
      const b = await mustGet(id, tx);

      // Statuses set by hand are only "confirmed" and "cancelled" (see bookingUpdateSchema).
      // "Awaiting payment" only comes from online checkout, which sets a hold expiry.
      // Checked-in and finished stays only move on through check-out.
      if (status && status !== b.status && (b.status === 'checked_in' || b.status === 'checked_out')) {
        throw new AppError(
          b.status === 'checked_in'
            ? 'This guest is checked in. Check them out instead.'
            : 'This stay has finished, so its status can no longer change.',
          409,
        );
      }
      // Making a booking active again (restoring a cancelled one, confirming one whose hold ran
      // out) must not overbook.
      if (status === 'confirmed' && !inventory.holdsInventory(b)) {
        if ((await inventory.roomsAvailable(tx, b.room_type_id, b.check_in, b.check_out, b.id)) < b.rooms) {
          throw new AppError('Not enough rooms free for these dates to restore this booking.', 409);
        }
      }

      await tx.run(
        `UPDATE bookings SET
           status = COALESCE($2, status),
           payment_status = COALESCE($3, payment_status),
           payment_method = COALESCE($4, payment_method),
           paid_at = CASE WHEN $3 = 'paid' AND paid_at IS NULL THEN $6 ELSE paid_at END,
           hold_expires_at = CASE WHEN COALESCE($2, status) <> 'pending_payment' THEN NULL ELSE hold_expires_at END,
           admin_notes = COALESCE($5, admin_notes),
           updated_at = now()
         WHERE id = $1`,
        [id, status ?? null, paymentStatus ?? null, paymentMethod ?? null, adminNotes ?? null, now()],
      );
    });
    return mustGet(id);
  }

  /** Checks a guest in, giving them specific rooms of the booked type that are ready and empty. */
  async function checkIn(id: number, roomIds: number[]): Promise<BookingWithRoom> {
    await db.tx(async (tx) => {
      const b = await getById(id, tx);
      if (!b) throw new AppError('Booking not found.', 404);
      if (b.status !== 'confirmed') {
        throw new AppError(
          b.status === 'pending_payment'
            ? 'This booking is still awaiting online payment. Confirm it or record a payment first.'
            : `Only confirmed bookings can be checked in. This one is ${STATUS_LABELS[b.status].toLowerCase()}.`,
          409,
        );
      }
      const day = today();
      if (b.check_in > day)
        throw new AppError(`This stay starts on ${b.check_in}. Check in on or after that day.`, 409);
      if (b.check_out <= day) throw new AppError('This stay has already ended.', 409);
      if (roomIds.length !== b.rooms) {
        throw new AppError(`Choose ${b.rooms} room${b.rooms === 1 ? '' : 's'} for this booking.`);
      }
      // Lock the rooms so two desks can't give the same room away at once.
      const rooms = await tx.query<RoomRow>('SELECT * FROM rooms WHERE id = ANY($1::int[]) FOR UPDATE', [roomIds]);
      for (const roomId of roomIds) {
        const room = rooms.find((r) => r.id === roomId);
        if (!room || !room.active) throw new AppError('That room is not available.', 404);
        if (room.room_type_id !== b.room_type_id) throw new AppError(`Room ${room.number} is not a ${b.room_name}.`);
        if (!(READY_STATUSES as readonly HousekeepingStatus[]).includes(room.housekeeping)) {
          throw new AppError(
            `Room ${room.number} is marked "${HOUSEKEEPING_LABELS[room.housekeeping]}". Choose another room, or update its status first.`,
            409,
          );
        }
        const occupant = await tx.one<{ reference: string }>(
          `SELECT b.reference FROM booking_rooms br JOIN bookings b ON b.id = br.booking_id
           WHERE br.room_id = $1 AND b.status = 'checked_in'`,
          [roomId],
        );
        if (occupant) throw new AppError(`Room ${room.number} already has a guest in it (${occupant.reference}).`, 409);
      }
      await tx.run('DELETE FROM booking_rooms WHERE booking_id = $1', [id]);
      for (const roomId of roomIds) {
        await tx.run('INSERT INTO booking_rooms (booking_id, room_id) VALUES ($1, $2)', [id, roomId]);
      }
      await tx.run(`UPDATE bookings SET status = 'checked_in', checked_in_at = $1, updated_at = now() WHERE id = $2`, [
        now(),
        id,
      ]);
    });
    return mustGet(id);
  }

  /** Checks a guest out. Their rooms are marked as needing cleaning. */
  async function checkOut(id: number, staffId: number | null = null): Promise<BookingWithRoom> {
    await db.tx(async (tx) => {
      const b = await getById(id, tx);
      if (!b) throw new AppError('Booking not found.', 404);
      if (b.status !== 'checked_in') throw new AppError('Only guests who are checked in can be checked out.', 409);
      const at = now();
      await tx.run(
        `UPDATE bookings SET status = 'checked_out', checked_out_at = $1, updated_at = now() WHERE id = $2`,
        [at, id],
      );
      await tx.run(
        `UPDATE rooms SET housekeeping = 'dirty', housekeeping_note = 'Guest checked out',
           housekeeping_updated_at = $1, housekeeping_updated_by = $2
         WHERE id IN (SELECT room_id FROM booking_rooms WHERE booking_id = $3) AND housekeeping <> 'out_of_order'`,
        [at, staffId, id],
      );
    });
    return mustGet(id);
  }

  return {
    getById: (id: number) => getById(id),
    getByRef,
    getByPaystackRef,
    create,
    startPayment,
    retryPayment,
    applyPayment,
    update,
    checkIn,
    checkOut,
  };
}
