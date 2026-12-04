// Room availability. A booking takes up rooms while it is confirmed or checked in, or
// while it is awaiting online payment and its hold has not run out.
import { addDays } from '../shared/dates.js';
import { toSqlTime, type BookingRow, type DB } from './db.js';

const ACTIVE_SQL = `(status IN ('confirmed','checked_in')
  OR (status = 'pending_payment' AND hold_expires_at > @now))`;

export interface BusiestNight {
  rooms: number;
  night: string | null;
}

export interface Inventory {
  /** True when the booking currently takes up its rooms. */
  holdsInventory(b: Pick<BookingRow, 'status' | 'hold_expires_at'>): boolean;
  /** The busiest night in [from, to) and how many rooms are taken on it. `to` = null: until the last booked night. */
  maxRoomsBooked(roomTypeId: number, from: string, to?: string | null, excludeBookingId?: number): BusiestNight;
  /** Rooms of a type free on every night of [checkIn, checkOut). */
  roomsAvailable(roomTypeId: number, checkIn: string, checkOut: string, excludeBookingId?: number): number;
  /** Marks unpaid bookings whose hold ran out as expired. Returns how many changed. */
  expireStaleHolds(): number;
}

export function createInventory(db: DB, now: () => Date): Inventory {
  const holdsInventory: Inventory['holdsInventory'] = (b) => {
    if (b.status === 'confirmed' || b.status === 'checked_in') return true;
    return b.status === 'pending_payment' && !!b.hold_expires_at && b.hold_expires_at > toSqlTime(now());
  };

  const overlapping = db.prepare<
    { roomTypeId: number; exclude: number; from: string; to: string | null; now: string },
    Pick<BookingRow, 'check_in' | 'check_out' | 'rooms'>
  >(
    `SELECT check_in, check_out, rooms FROM bookings
     WHERE room_type_id = @roomTypeId AND id != @exclude
       AND (@to IS NULL OR check_in < @to) AND check_out > @from AND ${ACTIVE_SQL}`,
  );

  const maxRoomsBooked: Inventory['maxRoomsBooked'] = (roomTypeId, from, to = null, excludeBookingId = 0) => {
    const rows = overlapping.all({ roomTypeId, exclude: excludeBookingId, from, to, now: toSqlTime(now()) });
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

  const totalRooms = db.prepare<[number], { total_rooms: number }>('SELECT total_rooms FROM room_types WHERE id = ?');

  const roomsAvailable: Inventory['roomsAvailable'] = (roomTypeId, checkIn, checkOut, excludeBookingId = 0) => {
    const type = totalRooms.get(roomTypeId);
    if (!type) return 0;
    return Math.max(0, type.total_rooms - maxRoomsBooked(roomTypeId, checkIn, checkOut, excludeBookingId).rooms);
  };

  const expire = db.prepare<{ now: string }>(
    `UPDATE bookings SET status = 'expired', updated_at = datetime('now')
     WHERE status = 'pending_payment' AND hold_expires_at <= @now`,
  );

  return {
    holdsInventory,
    maxRoomsBooked,
    roomsAvailable,
    expireStaleHolds: () => expire.run({ now: toSqlTime(now()) }).changes,
  };
}
