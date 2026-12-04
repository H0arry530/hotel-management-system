// Front desk: bookings, walk-ins, payments, check-in and check-out.
import { Router } from 'express';
import {
  adminBookingsQuerySchema,
  bookingRequestSchema,
  bookingUpdateSchema,
  checkInSchema,
  staySchema,
  todayIn,
} from '@grandhaven/shared';
import type { RoomAvailability } from '@grandhaven/shared';
import { BOOKING_SELECT } from '../bookings.js';
import type { AppContext } from '../context.js';
import type { BookingWithRoom, RoomTypeRow } from '../db.js';
import { toAdminBooking } from '../dto.js';
import { parse } from '../errors.js';
import { idParam } from './params.js';

export function frontDeskRouter(ctx: AppContext): Router {
  const { config, db, inventory, bookings, auth, now } = ctx;
  const router = Router();
  const today = () => todayIn(config.hotel.timezone, now());
  const view = auth.allow('bookings.view');
  const manage = auth.allow('bookings.manage');

  router.get('/bookings', view, async (req, res) => {
    const { status, view: list, q } = parse(adminBookingsQuerySchema, req.query);
    const where: string[] = [];
    const params: unknown[] = [today()];
    if (status) {
      params.push(status);
      where.push(`b.status = $${params.length}`);
    }
    if (list === 'arrivals') where.push(`b.check_in = $1 AND b.status = 'confirmed'`);
    // Includes guests who should have left already but have not been checked out.
    if (list === 'departures') where.push(`b.check_out <= $1 AND b.status = 'checked_in'`);
    if (list === 'inhouse') where.push(`b.status = 'checked_in'`);
    if (list === 'upcoming') where.push(`b.check_in >= $1 AND b.status IN ('confirmed', 'pending_payment')`);
    if (q) {
      params.push(`%${q}%`);
      const p = `$${params.length}`;
      where.push(
        `(b.reference ILIKE ${p} OR b.guest_name ILIKE ${p} OR b.guest_email ILIKE ${p} OR b.guest_phone ILIKE ${p})`,
      );
    }
    // $1 (today) is always passed; make sure the query mentions it.
    where.push('$1::text IS NOT NULL');
    const rows = await db.query<BookingWithRoom>(
      `${BOOKING_SELECT}
       FROM bookings b JOIN room_types r ON r.id = b.room_type_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${list === 'upcoming' ? 'b.check_in ASC' : 'b.created_at DESC, b.id DESC'} LIMIT 500`,
      params,
    );
    res.json({ bookings: rows.map(toAdminBooking) });
  });

  // Walk-in or phone booking
  router.post('/bookings', manage, async (req, res) => {
    const input = parse(bookingRequestSchema, req.body);
    const markPaid = (req.body as { markPaid?: unknown } | undefined)?.markPaid !== false;
    const booking = await bookings.create(input, { source: 'walk_in', markPaid });
    res.status(201).json({ booking: toAdminBooking(booking) });
  });

  router.patch('/bookings/:id', manage, async (req, res) => {
    const updated = await bookings.update(idParam(req.params.id), parse(bookingUpdateSchema, req.body));
    res.json({ booking: toAdminBooking(updated) });
  });

  router.post('/bookings/:id/check-in', manage, async (req, res) => {
    const { roomIds } = parse(checkInSchema, req.body);
    res.json({ booking: toAdminBooking(await bookings.checkIn(idParam(req.params.id), roomIds)) });
  });

  router.post('/bookings/:id/check-out', manage, async (req, res) => {
    const booking = await bookings.checkOut(idParam(req.params.id), res.locals.staff?.id ?? null);
    res.json({ booking: toAdminBooking(booking) });
  });

  // Free rooms per type for given dates, for the walk-in form.
  router.get('/availability', manage, async (req, res) => {
    const { checkIn, checkOut } = parse(staySchema, req.query);
    const types = await db.query<RoomTypeRow>('SELECT * FROM room_types WHERE active ORDER BY price_per_night');
    const roomTypes = await Promise.all(
      types.map(async (r): Promise<RoomAvailability> => ({
        id: r.id,
        name: r.name,
        pricePerNight: r.price_per_night,
        capacity: r.capacity,
        available: await inventory.roomsAvailable(db, r.id, checkIn, checkOut),
      })),
    );
    res.json({ roomTypes });
  });

  return router;
}
