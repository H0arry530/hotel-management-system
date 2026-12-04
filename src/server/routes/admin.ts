import { Router } from 'express';
import { addDays, todayIn } from '../../shared/dates.js';
import {
  adminBookingsQuerySchema,
  bookingRequestSchema,
  bookingUpdateSchema,
  loginSchema,
  messageUpdateSchema,
  roomTypeSchema,
  staySchema,
} from '../../shared/schemas.js';
import type { AdminRoomType, DashboardStats, ForecastNight, RoomAvailability } from '../../shared/types.js';
import type { AppContext } from '../context.js';
import type { BookingWithRoom, MessageRow, RoomTypeRow } from '../db.js';
import { toAdminBooking, toMessage, toRoomType } from '../dto.js';
import { AppError, parse } from '../errors.js';

const idParam = (raw: string | undefined) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Not found.', 404);
  return id;
};

export function adminRouter(ctx: AppContext): Router {
  const { config, db, inventory, bookings, auth, now } = ctx;
  const router = Router();
  const today = () => todayIn(config.hotel.timezone, now());
  const count = (sql: string, ...params: unknown[]) => db.prepare<unknown[], { n: number }>(sql).get(...params)?.n ?? 0;

  // ---------- session ----------
  router.post('/login', (req, res) => {
    if (auth.tooManyAttempts(req.ip ?? '')) throw new AppError('Too many attempts. Try again in 15 minutes.', 429);
    const { email, password } = parse(loginSchema, req.body);
    if (!auth.checkCredentials(email, password)) throw new AppError('Incorrect email or password.', 401);
    auth.startSession(res);
    res.json({ ok: true });
  });
  router.post('/logout', (_req, res) => {
    auth.endSession(res);
    res.json({ ok: true });
  });
  router.get('/me', (req, res) => {
    res.json({ loggedIn: auth.isLoggedIn(req) });
  });

  router.use(auth.requireAdmin);

  // ---------- dashboard ----------
  router.get('/stats', (_req, res) => {
    const day = today();
    const totalRooms = count('SELECT COALESCE(SUM(total_rooms), 0) AS n FROM room_types WHERE active = 1');
    const activeTypes = db.prepare<[], { id: number }>('SELECT id FROM room_types WHERE active = 1').all();

    // Occupancy for the next 14 nights. "Taken" includes unpaid online holds, the same rule the booking form uses.
    const forecast: ForecastNight[] = Array.from({ length: 14 }, (_, i) => {
      const night = addDays(day, i);
      const free = activeTypes.reduce((sum, t) => sum + inventory.roomsAvailable(t.id, night, addDays(night, 1)), 0);
      return { date: night, occupied: totalRooms - free, total: totalRooms };
    });
    const occupiedTonight = forecast[0]?.occupied ?? 0;

    const stats: DashboardStats = {
      today: day,
      totalRooms,
      occupiedTonight,
      occupancyPct: totalRooms ? Math.round((occupiedTonight / totalRooms) * 100) : 0,
      arrivalsToday: count(`SELECT COUNT(*) AS n FROM bookings WHERE check_in = ? AND status = 'confirmed'`, day),
      departuresToday: count(`SELECT COUNT(*) AS n FROM bookings WHERE check_out = ? AND status = 'checked_in'`, day),
      inHouse: count(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'checked_in'`),
      pendingPayment: count(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending_payment'`),
      revenueThisMonth: count(
        `SELECT COALESCE(SUM(total_amount), 0) AS n FROM bookings WHERE payment_status = 'paid' AND substr(paid_at, 1, 10) >= ?`,
        `${day.slice(0, 8)}01`,
      ),
      outstandingBalance: count(
        `SELECT COALESCE(SUM(total_amount), 0) AS n FROM bookings
         WHERE payment_status = 'unpaid' AND status IN ('confirmed', 'checked_in')`,
      ),
      unreadMessages: count('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0'),
      forecast,
    };
    res.json(stats);
  });

  // ---------- bookings ----------
  router.get('/bookings', (req, res) => {
    const { status, view, q } = parse(adminBookingsQuerySchema, req.query);
    const where: string[] = [];
    const params: Record<string, string> = { today: today() };
    if (status) {
      where.push('b.status = @status');
      params.status = status;
    }
    if (view === 'arrivals') where.push(`b.check_in = @today AND b.status = 'confirmed'`);
    if (view === 'departures') where.push(`b.check_out = @today AND b.status = 'checked_in'`);
    if (view === 'inhouse') where.push(`b.status = 'checked_in'`);
    if (view === 'upcoming') where.push(`b.check_in >= @today AND b.status IN ('confirmed', 'pending_payment')`);
    if (q) {
      where.push('(b.reference LIKE @q OR b.guest_name LIKE @q OR b.guest_email LIKE @q OR b.guest_phone LIKE @q)');
      params.q = `%${q}%`;
    }
    const rows = db
      .prepare<Record<string, string>, BookingWithRoom>(
        `SELECT b.*, r.name AS room_name, r.image_url AS room_image
         FROM bookings b JOIN room_types r ON r.id = b.room_type_id
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY ${view === 'upcoming' ? 'b.check_in ASC' : 'b.created_at DESC, b.id DESC'} LIMIT 500`,
      )
      .all(params);
    res.json({ bookings: rows.map(toAdminBooking) });
  });

  // Walk-in or phone booking
  router.post('/bookings', (req, res) => {
    const input = parse(bookingRequestSchema, req.body);
    const markPaid = (req.body as { markPaid?: unknown } | undefined)?.markPaid !== false;
    res.status(201).json({ booking: toAdminBooking(bookings.create(input, { source: 'walk_in', markPaid })) });
  });

  router.patch('/bookings/:id', (req, res) => {
    const updated = bookings.update(idParam(req.params.id), parse(bookingUpdateSchema, req.body));
    res.json({ booking: toAdminBooking(updated) });
  });

  // Free rooms per type for given dates, for the walk-in form.
  router.get('/availability', (req, res) => {
    const { checkIn, checkOut } = parse(staySchema, req.query);
    const roomTypes = db
      .prepare<[], RoomTypeRow>('SELECT * FROM room_types WHERE active = 1 ORDER BY price_per_night')
      .all()
      .map((r): RoomAvailability => ({
        id: r.id,
        name: r.name,
        pricePerNight: r.price_per_night,
        capacity: r.capacity,
        available: inventory.roomsAvailable(r.id, checkIn, checkOut),
      }));
    res.json({ roomTypes });
  });

  // ---------- room types ----------
  router.get('/room-types', (_req, res) => {
    const day = today();
    const roomTypes = db
      .prepare<[], RoomTypeRow>('SELECT * FROM room_types ORDER BY price_per_night')
      .all()
      .map((r): AdminRoomType => ({
        ...toRoomType(r),
        availableTonight: inventory.roomsAvailable(r.id, day, addDays(day, 1)),
      }));
    res.json({ roomTypes });
  });

  const getRoomType = (id: number) =>
    db.prepare<[number], RoomTypeRow>('SELECT * FROM room_types WHERE id = ?').get(id);

  router.post('/room-types', (req, res) => {
    const f = parse(roomTypeSchema, req.body);
    const id = Number(
      db
        .prepare(
          `INSERT INTO room_types (name, description, price_per_night, capacity, total_rooms, image_url, amenities, active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          f.name,
          f.description,
          f.pricePerNight,
          f.capacity,
          f.totalRooms,
          f.imageUrl,
          JSON.stringify(f.amenities),
          f.active ? 1 : 0,
        ).lastInsertRowid,
    );
    res.status(201).json({ roomType: toRoomType(getRoomType(id)!) });
  });

  router.put('/room-types/:id', (req, res) => {
    const id = idParam(req.params.id);
    if (!getRoomType(id)) throw new AppError('Not found.', 404);
    const f = parse(roomTypeSchema, req.body);
    // Don't allow fewer rooms than are already booked on some future night.
    const busiest = inventory.maxRoomsBooked(id, today());
    if (f.totalRooms < busiest.rooms) {
      throw new AppError(
        `${busiest.rooms} rooms of this type are already booked on ${busiest.night}. ` +
          'Move or cancel those bookings before lowering the number of rooms.',
        409,
      );
    }
    db.prepare(
      `UPDATE room_types SET name = ?, description = ?, price_per_night = ?, capacity = ?, total_rooms = ?,
         image_url = ?, amenities = ?, active = ? WHERE id = ?`,
    ).run(
      f.name,
      f.description,
      f.pricePerNight,
      f.capacity,
      f.totalRooms,
      f.imageUrl,
      JSON.stringify(f.amenities),
      f.active ? 1 : 0,
      id,
    );
    res.json({ roomType: toRoomType(getRoomType(id)!) });
  });

  // ---------- messages ----------
  router.get('/messages', (_req, res) => {
    const rows = db.prepare<[], MessageRow>('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 300').all();
    res.json({ messages: rows.map(toMessage) });
  });

  router.patch('/messages/:id', (req, res) => {
    const { isRead } = parse(messageUpdateSchema, req.body);
    const changed = db
      .prepare('UPDATE messages SET is_read = ? WHERE id = ?')
      .run(isRead ? 1 : 0, idParam(req.params.id)).changes;
    if (!changed) throw new AppError('Not found.', 404);
    res.json({ ok: true });
  });

  return router;
}
