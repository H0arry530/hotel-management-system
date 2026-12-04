// Room availability. A booking takes up rooms while it is confirmed or checked in, or
// while it is awaiting online payment and its hold has not run out. A type's sellable rooms
// are its active room numbers that are not out of order.
import { addDays } from '@grandhaven/shared';
import type { BookingRow, Db } from './db.js';
import { AppError } from './errors.js';

const ACTIVE_SQL = `(status IN ('confirmed','checked_in') OR (status = 'pending_payment' AND hold_expires_at > $5))`;

export interface BusiestNight {
  rooms: number;
  night: string | null;
}

export interface Inventory {
  /** True when the booking currently takes up its rooms. */
  holdsInventory(b: Pick<BookingRow, 'status' | 'hold_expires_at'>): boolean;
  /** The busiest night in [from, to) and how many rooms are taken on it. `to` = null: until the last booked night. */
  maxRoomsBooked(
    db: Db,
    roomTypeId: number,
    from: string,
    to?: string | null,
    excludeBookingId?: number,
  ): Promise<BusiestNight>;
  /** Active rooms of a type that are not out of order. */
  sellableRooms(db: Db, roomTypeId: number): Promise<number>;
  /**
   * Throws a 409 if taking `count` rooms of a type out of service (out of order, inactive, or
   * moved to another type) would leave fewer rooms than are booked on some night from today.
   */
  assertCanRemoveRooms(db: Db, roomTypeId: number, today: string, count?: number): Promise<void>;
  /** Rooms of a type free on every night of [checkIn, checkOut). */
  roomsAvailable(
    db: Db,
    roomTypeId: number,
    checkIn: string,
    checkOut: string,
    excludeBookingId?: number,
  ): Promise<number>;
  /** Marks unpaid bookings whose hold ran out as expired. Returns how many changed. */
  expireStaleHolds(db: Db): Promise<number>;
}

export function createInventory(now: () => Date): Inventory {
  const holdsInventory: Inventory['holdsInventory'] = (b) => {
    if (b.status === 'confirmed' || b.status === 'checked_in') return true;
    return b.status === 'pending_payment' && !!b.hold_expires_at && new Date(b.hold_expires_at) > now();
  };

  const maxRoomsBooked: Inventory['maxRoomsBooked'] = async (db, roomTypeId, from, to = null, excludeBookingId = 0) => {
    const rows = await db.query<Pick<BookingRow, 'check_in' | 'check_out' | 'rooms'>>(
      `SELECT check_in, check_out, rooms FROM bookings
       WHERE room_type_id = $1 AND id <> $2 AND ($4::text IS NULL OR check_in < $4) AND check_out > $3 AND ${ACTIVE_SQL}`,
      [roomTypeId, excludeBookingId, from, to, now()],
    );
    if (rows.length === 0) return { rooms: 0, night: null };
    const end = to ?? rows.reduce((last, r) => (r.check_out > last ? r.check_out : last), from);
    let busiest: BusiestNight = { rooms: 0, night: null };
    // Count per night, so back-to-back bookings don't double count.
    for (let night = from; night < end; night = addDays(night, 1)) {
      let used = 0;
      for (const r of rows) if (r.check_in <= night && r.check_out > night) used += r.rooms;
      if (used > busiest.rooms) busiest = { rooms: used, night };
    }
    return busiest;
  };

  const sellableRooms: Inventory['sellableRooms'] = async (db, roomTypeId) =>
    (
      await db.one<{ n: number }>(
        `SELECT COUNT(*)::int AS n FROM rooms WHERE room_type_id = $1 AND active AND housekeeping <> 'out_of_order'`,
        [roomTypeId],
      )
    )?.n ?? 0;

  return {
    holdsInventory,
    maxRoomsBooked,
    sellableRooms,
    async assertCanRemoveRooms(db, roomTypeId, today, count = 1) {
      const busiest = await maxRoomsBooked(db, roomTypeId, today);
      if ((await sellableRooms(db, roomTypeId)) - count < busiest.rooms) {
        throw new AppError(
          `${busiest.rooms} rooms of this type are booked on ${busiest.night}, so this room is needed. ` +
            'Move or cancel a booking first.',
          409,
        );
      }
    },
    async roomsAvailable(db, roomTypeId, checkIn, checkOut, excludeBookingId = 0) {
      const [sellable, booked] = await Promise.all([
        sellableRooms(db, roomTypeId),
        maxRoomsBooked(db, roomTypeId, checkIn, checkOut, excludeBookingId),
      ]);
      return Math.max(0, sellable - booked.rooms);
    },
    expireStaleHolds: (db) =>
      db.run(
        `UPDATE bookings SET status = 'expired', updated_at = now()
         WHERE status = 'pending_payment' AND hold_expires_at <= $1`,
        [now()],
      ),
  };
}
