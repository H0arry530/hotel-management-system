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

  router.get('/bookings', view, (req, res) => {
    const { status, view: list, q } = parse(adminBookingsQuerySchema, req.query);
    const where: string[] = [];
    const params: Record<string, string> = { today: today() };
    if (status) {
      where.push('b.status = @status');
      params.status = status;
    }
    if (list === 'arrivals') where.push(`b.check_in = @today AND b.status = 'confirmed'`);
    // Includes guests who should have left already but have not been checked out.
    if (list === 'departures') where.push(`b.check_out <= @today AND b.status = 'checked_in'`);
    if (list === 'inhouse') where.push(`b.status = 'checked_in'`);
    if (list === 'upcoming') where.push(`b.check_in >= @today AND b.status IN ('confirmed', 'pending_payment')`);
    if (q) {
      where.push('(b.reference LIKE @q OR b.guest_name LIKE @q OR b.guest_email LIKE @q OR b.guest_phone LIKE @q)');
      params.q = `%${q}%`;
    }
    const rows = db
      .prepare<Record<string, string>, BookingWithRoom>(
        `${BOOKING_SELECT}
         FROM bookings b JOIN room_types r ON r.id = b.room_type_id
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY ${list === 'upcoming' ? 'b.check_in ASC' : 'b.created_at DESC, b.id DESC'} LIMIT 500`,
      )
      .all(params);
    res.json({ bookings: rows.map(toAdminBooking) });
  });

  // Walk-in or phone booking
  router.post('/bookings', manage, (req, res) => {
    const input = parse(bookingRequestSchema, req.body);
    const markPaid = (req.body as { markPaid?: unknown } | undefined)?.markPaid !== false;
    res.status(201).json({ booking: toAdminBooking(bookings.create(input, { source: 'walk_in', markPaid })) });
  });

  router.patch('/bookings/:id', manage, (req, res) => {
    const updated = bookings.update(idParam(req.params.id), parse(bookingUpdateSchema, req.body));
    res.json({ booking: toAdminBooking(updated) });
  });

  router.post('/bookings/:id/check-in', manage, (req, res) => {
    const { roomIds } = parse(checkInSchema, req.body);
    res.json({ booking: toAdminBooking(bookings.checkIn(idParam(req.params.id), roomIds)) });
  });

  router.post('/bookings/:id/check-out', manage, (req, res) => {
    res.json({ booking: toAdminBooking(bookings.checkOut(idParam(req.params.id), res.locals.staff?.id ?? null)) });
  });

  // Free rooms per type for given dates, for the walk-in form.
  router.get('/availability', manage, (req, res) => {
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

  return router;
}
