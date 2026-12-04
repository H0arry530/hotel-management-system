// Request schemas shared by the API (to validate input) and the UI (to validate forms).
import { z } from 'zod';
import {
  BOOKING_STATUSES,
  BOOKING_VIEWS,
  MAX_GUESTS_PER_BOOKING,
  MAX_NIGHTS,
  MAX_ROOMS_PER_BOOKING,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from './constants.js';
import { isIsoDate, nightsBetween } from './dates.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isoDate = (message = 'Please choose a valid date.') => z.string({ error: message }).refine(isIsoDate, message);

const email = z
  .string({ error: 'Please enter a valid email address.' })
  .trim()
  .toLowerCase()
  .max(160, 'That email address is too long.')
  .regex(EMAIL_RE, 'Please enter a valid email address.');

const phone = z
  .string({ error: 'Please enter a valid phone / WhatsApp number.' })
  .trim()
  .max(40, 'That phone number is too long.')
  .refine((p) => p.replace(/\D/g, '').length >= 7, 'Please enter a valid phone / WhatsApp number.');

const intIn = (min: number, max: number, message: string) =>
  z.coerce.number({ error: message }).int(message).min(min, message).max(max, message);

/** A stay: check-out after check-in, and not too long. */
const stayShape = {
  checkIn: isoDate('Please choose a valid check-in date.'),
  checkOut: isoDate('Please choose a valid check-out date.'),
};

function checkStay(v: { checkIn: string; checkOut: string }, ctx: z.RefinementCtx) {
  if (!isIsoDate(v.checkIn) || !isIsoDate(v.checkOut)) return;
  const nights = nightsBetween(v.checkIn, v.checkOut);
  if (nights < 1) {
    ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Check-out must be at least one day after check-in.' });
  } else if (nights > MAX_NIGHTS) {
    ctx.addIssue({
      code: 'custom',
      path: ['checkOut'],
      message: `Stays longer than ${MAX_NIGHTS} nights: please contact us directly.`,
    });
  }
}

export const staySchema = z.object(stayShape).superRefine(checkStay);

export const roomsQuerySchema = z
  .object({
    checkIn: isoDate().optional(),
    checkOut: isoDate().optional(),
    guests: intIn(1, MAX_GUESTS_PER_BOOKING, 'Please choose the number of guests.').default(1),
  })
  .superRefine((v, ctx) => {
    if (v.checkIn && v.checkOut) checkStay({ checkIn: v.checkIn, checkOut: v.checkOut }, ctx);
    else if (v.checkIn || v.checkOut) ctx.addIssue({ code: 'custom', message: 'Please choose both dates.' });
  });

export const quoteQuerySchema = z
  .object({
    ...stayShape,
    roomTypeId: z.coerce.number().int().positive(),
    rooms: intIn(1, MAX_ROOMS_PER_BOOKING, 'Please choose between 1 and 10 rooms.').default(1),
  })
  .superRefine(checkStay);

export const bookingRequestSchema = z
  .object({
    ...stayShape,
    roomTypeId: z.coerce.number({ error: 'Please choose a room.' }).int().positive('Please choose a room.'),
    rooms: intIn(1, MAX_ROOMS_PER_BOOKING, 'Please choose between 1 and 10 rooms.'),
    guests: intIn(1, MAX_GUESTS_PER_BOOKING, `Please enter between 1 and ${MAX_GUESTS_PER_BOOKING} guests.`),
    name: z.string({ error: 'Please enter your full name.' }).trim().min(1, 'Please enter your full name.').max(120),
    email,
    phone,
    specialRequests: z.string().trim().max(1000, 'Please keep special requests under 1000 characters.').default(''),
    paymentMethod: z.enum(PAYMENT_METHODS, { error: 'Please choose a payment option.' }),
  })
  .superRefine(checkStay);
export type BookingRequest = z.output<typeof bookingRequestSchema>;
export type BookingRequestInput = z.input<typeof bookingRequestSchema>;

export const bookingLookupSchema = z.object({ email });

export const contactSchema = z.object({
  name: z.string({ error: 'Please enter your name.' }).trim().min(1, 'Please enter your name.').max(120),
  email,
  phone: z.string().trim().max(40).default(''),
  message: z
    .string({ error: 'Please write a message.' })
    .trim()
    .min(5, 'Please write a slightly longer message.')
    .max(3000, 'Please keep your message under 3000 characters.'),
});
export type ContactRequest = z.output<typeof contactSchema>;
export type ContactRequestInput = z.input<typeof contactSchema>;

// ---------- admin ----------

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Please enter your email.'),
  password: z.string().min(1, 'Please enter your password.'),
});
export type LoginRequest = z.output<typeof loginSchema>;

export const adminBookingsQuerySchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  view: z.enum(BOOKING_VIEWS).optional(),
  q: z.string().trim().max(100).optional(),
});
export type AdminBookingsQuery = z.output<typeof adminBookingsQuerySchema>;

export const bookingUpdateSchema = z
  .object({
    status: z.enum(BOOKING_STATUSES, { error: 'Invalid status.' }).optional(),
    paymentStatus: z.enum(PAYMENT_STATUSES, { error: 'Invalid payment status.' }).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS, { error: 'Invalid payment method.' }).optional(),
    adminNotes: z.string().trim().max(2000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update.');
export type BookingUpdate = z.output<typeof bookingUpdateSchema>;

const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (u) => u === '' || /^https?:\/\//i.test(u) || (u.startsWith('/') && !u.startsWith('//')),
    'Image URL must start with http(s):// or /',
  );

export const roomTypeSchema = z.object({
  name: z.string({ error: 'Name is required.' }).trim().min(1, 'Name is required.').max(100),
  description: z.string().trim().max(2000).default(''),
  pricePerNight: z.coerce
    .number({ error: 'Price must be a positive number.' })
    .positive('Price must be a positive number.')
    .max(100_000_000)
    .transform(Math.round),
  capacity: intIn(1, 20, 'Guests per room must be between 1 and 20.'),
  totalRooms: intIn(0, 1000, 'Number of rooms must be between 0 and 1000.'),
  imageUrl: imageUrl.default(''),
  amenities: z
    .array(z.string().trim().max(60, 'Each amenity must be under 60 characters.'))
    .max(20, 'Add at most 20 amenities.')
    .default([])
    .transform((list) => list.filter(Boolean)),
  active: z.boolean().default(true),
});
export type RoomTypeRequest = z.output<typeof roomTypeSchema>;
export type RoomTypeRequestInput = z.input<typeof roomTypeSchema>;

export const messageUpdateSchema = z.object({ isRead: z.boolean() });

/** The first readable message from a validation error, for showing to people. */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid request.';
  return issue.message;
}
