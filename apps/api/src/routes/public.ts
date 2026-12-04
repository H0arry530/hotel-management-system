import { Router } from 'express';
import { nightsBetween } from '@grandhaven/shared';
import {
  bookingLookupSchema,
  bookingRequestSchema,
  contactSchema,
  quoteQuerySchema,
  roomsQuerySchema,
} from '@grandhaven/shared';
import type {
  CreateBookingResponse,
  PublicBooking,
  Quote,
  RoomOffer,
  RoomsResponse,
  SiteConfig,
} from '@grandhaven/shared';
import type { AppContext } from '../context.js';
import type { RoomTypeRow } from '../db.js';
import { parseAmenities, toPublicBooking } from '../dto.js';
import { AppError, parse } from '../errors.js';
import { createLimiter } from '../ratelimit.js';

const sameEmail = (a: string, b: unknown) =>
  a.trim().toLowerCase() ===
  String(b ?? '')
    .trim()
    .toLowerCase();

export function publicRouter(ctx: AppContext): Router {
  const { config, db, inventory, bookings, payments, mailer } = ctx;
  const router = Router();
  const bookingLimiter = createLimiter({ windowMs: 60 * 60 * 1000, max: config.limits.bookingsPerIpPerHour });

  router.get('/config', (_req, res) => {
    const body: SiteConfig = {
      hotel: config.hotel,
      allowPayAtHotel: config.allowPayAtHotel,
      holdMinutes: config.holdMinutes,
      paymentSimulator: config.paymentSimulator,
      demo: config.demo,
      demoResetHours: config.demo ? config.demoResetHours : null,
      demoAccounts: config.showDemoLogins ? config.demoStaff : null,
    };
    res.json(body);
  });

  // Rooms shown online, with availability and the stay total when dates are given.
  router.get('/rooms', async (req, res) => {
    const { checkIn, checkOut, guests } = parse(roomsQuerySchema, req.query);
    const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : null;
    const rows = await db.query<RoomTypeRow>('SELECT * FROM room_types WHERE active ORDER BY price_per_night');
    const rooms = await Promise.all(
      rows.map(async (r): Promise<RoomOffer> => {
        const available = checkIn && checkOut ? await inventory.roomsAvailable(db, r.id, checkIn, checkOut) : null;
        const roomsNeeded = Math.ceil(guests / r.capacity);
        return {
          id: r.id,
          name: r.name,
          description: r.description,
          pricePerNight: r.price_per_night,
          capacity: r.capacity,
          imageUrl: r.image_url,
          amenities: parseAmenities(r.amenities),
          available,
          roomsNeeded,
          canBook: available === null || available >= roomsNeeded,
          totalForStay: nights === null ? null : r.price_per_night * nights * roomsNeeded,
        };
      }),
    );
    res.json({ nights, rooms } satisfies RoomsResponse);
  });

  router.get('/quote', async (req, res) => {
    const q = parse(quoteQuerySchema, req.query);
    const r = await db.one<RoomTypeRow>('SELECT * FROM room_types WHERE id = $1 AND active', [q.roomTypeId]);
    if (!r) throw new AppError('Room not found.', 404);
    const nights = nightsBetween(q.checkIn, q.checkOut);
    res.json({
      nights,
      available: await inventory.roomsAvailable(db, r.id, q.checkIn, q.checkOut),
      total: r.price_per_night * nights * q.rooms,
    } satisfies Quote);
  });

  router.post('/bookings', async (req, res) => {
    if (bookingLimiter.hit(req.ip ?? '')) {
      throw new AppError(
        'You have made several bookings in a short time. Please contact us on WhatsApp to book more.',
        429,
      );
    }
    const booking = await bookings.create(parse(bookingRequestSchema, req.body), { source: 'online' });
    let paymentUrl: string | null = null;
    if (booking.payment_method === 'paystack') {
      try {
        paymentUrl = await bookings.startPayment(booking);
      } catch (err) {
        // Keep the hold, so the guest can retry from the booking page.
        console.error('Payment start failed:', err instanceof Error ? err.message : err);
      }
    }
    res.status(201).json({ booking: toPublicBooking(booking), paymentUrl } satisfies CreateBookingResponse);
  });

  // Look up a booking: needs both the reference and the guest's email.
  router.get('/bookings/:ref', async (req, res) => {
    const b = await bookings.getByRef(req.params.ref);
    if (!b || !sameEmail(b.guest_email, req.query.email)) {
      throw new AppError('No booking found with that reference and email.', 404);
    }
    res.json({ booking: toPublicBooking(b) });
  });

  router.post('/bookings/:ref/pay', async (req, res) => {
    const { email } = parse(bookingLookupSchema, req.body);
    const b = await bookings.getByRef(req.params.ref);
    if (!b || !sameEmail(b.guest_email, email)) throw new AppError('Booking not found.', 404);
    res.json({ paymentUrl: await bookings.retryPayment(b) });
  });

  // The guest is back from the payment page (?reference=...): check the payment with the provider.
  router.get('/payments/verify', async (req, res) => {
    const psRef = String(req.query.reference ?? '');
    const b = await bookings.getByPaystackRef(psRef);
    if (!b) throw new AppError('Payment reference not recognised.', 404);
    if (b.payment_status === 'paid') {
      res.json({ booking: toPublicBooking(b) });
      return;
    }
    const payment = await payments.verify(psRef, { amount: b.total_amount, currency: config.hotel.currency });
    if (payment.status !== 'success') {
      throw new AppError(`Payment ${payment.status || 'not completed'}.`, 402, { booking: toPublicBooking(b) });
    }
    const updated: PublicBooking = toPublicBooking(await bookings.applyPayment(b, payment));
    res.json({ booking: updated });
  });

  // Paystack webhook (set in the Paystack dashboard to <BASE_URL>/api/payments/webhook).
  // Replies 200 only once the payment is recorded; on a temporary failure it replies 500 so
  // Paystack retries. applyPayment is idempotent, so retries are safe.
  router.post('/payments/webhook', async (req, res) => {
    if (!payments.isValidWebhook(req.rawBody, req.get('x-paystack-signature'))) {
      res.sendStatus(401);
      return;
    }
    const event = req.body as { event?: string; data?: { reference?: string } };
    const psRef = event.data?.reference ?? '';
    if (event.event !== 'charge.success') {
      res.sendStatus(200);
      return;
    }
    try {
      const b = await bookings.getByPaystackRef(psRef);
      if (!b) console.error(`Webhook: no booking for Paystack reference ${psRef}`);
      if (b && b.payment_status !== 'paid') {
        // Re-verify with Paystack rather than trusting the payload alone.
        const payment = await payments.verify(psRef, { amount: b.total_amount, currency: config.hotel.currency });
        if (payment.status === 'success') await bookings.applyPayment(b, payment);
      }
      res.sendStatus(200);
    } catch (err) {
      if (err instanceof AppError && err.status < 500) {
        // Permanent problem (e.g. amount or currency mismatch): retrying will not help.
        console.error(`Webhook: payment ${psRef} rejected: ${err.message}`);
        res.sendStatus(200);
        return;
      }
      console.error('Webhook processing error (Paystack will retry):', err instanceof Error ? err.message : err);
      res.sendStatus(500);
    }
  });

  router.post('/contact', async (req, res) => {
    const m = parse(contactSchema, req.body);
    await db.run('INSERT INTO messages (name, email, phone, message) VALUES ($1, $2, $3, $4)', [
      m.name,
      m.email,
      m.phone,
      m.message,
    ]);
    void mailer.contactReceived(m);
    res.status(201).json({ ok: true });
  });

  return router;
}
