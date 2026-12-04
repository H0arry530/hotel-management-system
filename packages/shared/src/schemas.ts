// Request schemas shared by the API (to validate input) and the UI (to validate forms).
import { z } from 'zod';
import {
  BOOKING_STATUSES,
  BOOKING_VIEWS,
  HOUSEKEEPING_STATUSES,
  MANUAL_STATUSES,
  MAX_GUESTS_PER_BOOKING,
  MAX_NIGHTS,
  MAX_ROOMS_PER_BOOKING,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  FINANCE_PERIODS,
  MOVEMENT_KINDS,
  REMITTANCE_METHODS,
  REMITTANCE_STATUSES,
  REMITTING_DEPARTMENTS,
  SALES_DEPARTMENTS,
  STAFF_ROLES,
  STOCK_LOCATIONS,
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
    status: z.enum(MANUAL_STATUSES, { error: 'Use check-in or check-out for that.' }).optional(),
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

// ---------- rooms and housekeeping ----------

export const roomSchema = z.object({
  number: z
    .string({ error: 'Room number is required.' })
    .trim()
    .toUpperCase()
    .min(1, 'Room number is required.')
    .max(10, 'Room number must be 10 characters or fewer.')
    .regex(/^[A-Z0-9-]+$/, 'Use letters, numbers and dashes only (for example 101 or B-12).'),
  roomTypeId: z.coerce.number({ error: 'Choose a room type.' }).int().positive('Choose a room type.'),
  floor: intIn(0, 200, 'Floor must be between 0 and 200.'),
  active: z.boolean().default(true),
});
export type RoomRequest = z.output<typeof roomSchema>;
export type RoomRequestInput = z.input<typeof roomSchema>;

export const housekeepingUpdateSchema = z.object({
  status: z.enum(HOUSEKEEPING_STATUSES, { error: 'Choose a room status.' }),
  note: z.string().trim().max(300, 'Please keep the note under 300 characters.').default(''),
});
export type HousekeepingUpdate = z.output<typeof housekeepingUpdateSchema>;
export type HousekeepingUpdateInput = z.input<typeof housekeepingUpdateSchema>;

export const checkInSchema = z.object({
  roomIds: z
    .array(z.number().int().positive(), { error: 'Choose the rooms to give the guest.' })
    .min(1, 'Choose the rooms to give the guest.')
    .max(MAX_ROOMS_PER_BOOKING)
    .refine((ids) => new Set(ids).size === ids.length, 'Each room can only be chosen once.'),
});
export type CheckInRequest = z.output<typeof checkInSchema>;

// ---------- staff ----------

const password = z
  .string({ error: 'Password must be at least 8 characters.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(200, 'Password is too long.');

export const staffCreateSchema = z.object({
  name: z.string({ error: 'Please enter a name.' }).trim().min(1, 'Please enter a name.').max(120),
  email,
  role: z.enum(STAFF_ROLES, { error: 'Choose a role.' }),
  password,
});
export type StaffCreateRequest = z.output<typeof staffCreateSchema>;
export type StaffCreateRequestInput = z.input<typeof staffCreateSchema>;

export const staffUpdateSchema = z
  .object({
    name: z.string().trim().min(1, 'Please enter a name.').max(120).optional(),
    role: z.enum(STAFF_ROLES, { error: 'Choose a role.' }).optional(),
    active: z.boolean().optional(),
    password: password.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update.');
export type StaffUpdateRequest = z.output<typeof staffUpdateSchema>;

// ---------- stock ----------

const money = (message: string) =>
  z.coerce.number({ error: message }).int(message).min(0, message).max(1_000_000_000, message);
const units = (message = 'Enter a whole number of at least 1.') =>
  z.coerce.number({ error: message }).int(message).min(1, message).max(1_000_000, message);
const itemId = z.coerce.number({ error: 'Choose a product.' }).int().positive('Choose a product.');
const note = z.string().trim().max(300, 'Please keep the note under 300 characters.').default('');

export const itemSchema = z.object({
  name: z.string({ error: 'Name is required.' }).trim().min(1, 'Name is required.').max(100),
  category: z
    .string()
    .trim()
    .max(60)
    .default('General')
    .transform((c) => c || 'General'),
  unit: z.string({ error: 'Unit is required.' }).trim().min(1, 'Unit is required, e.g. bottle, crate, kg.').max(20),
  reorderLevel: z.coerce
    .number({ error: 'Reorder level must be a whole number.' })
    .int('Reorder level must be a whole number.')
    .min(0, 'Reorder level must be 0 or more.')
    .max(1_000_000),
  costPrice: money('Cost price must be 0 or more.'),
  salePrice: money('Selling price must be 0 or more.'),
  active: z.boolean().default(true),
});
export type ItemRequest = z.output<typeof itemSchema>;
export type ItemRequestInput = z.input<typeof itemSchema>;

export const purchaseSchema = z.object({
  itemId,
  quantity: units(),
  unitCost: money('Cost must be 0 or more.'),
  supplier: z.string().trim().max(120).default(''),
  note,
  businessDate: isoDate().optional(),
});
export type PurchaseRequest = z.output<typeof purchaseSchema>;
export type PurchaseRequestInput = z.input<typeof purchaseSchema>;

export const issueSchema = z.object({
  itemId,
  quantity: units(),
  to: z.enum(['bar', 'restaurant'], { error: 'Choose where the stock is going.' }),
  note,
});
export type IssueRequest = z.output<typeof issueSchema>;
export type IssueRequestInput = z.input<typeof issueSchema>;

export const adjustmentSchema = z.object({
  itemId,
  location: z.enum(STOCK_LOCATIONS, { error: 'Choose a location.' }),
  /** Negative: stock lost (breakage, waste, count short). Positive: stock found. */
  quantity: z.coerce
    .number({ error: 'Enter how many units, e.g. -2 for two broken.' })
    .int('Enter a whole number.')
    .min(-1_000_000)
    .max(1_000_000)
    .refine((n) => n !== 0, 'The change cannot be 0.'),
  reason: z.string({ error: 'Say why.' }).trim().min(3, 'Say why, e.g. "2 bottles broken".').max(300),
});
export type AdjustmentRequest = z.output<typeof adjustmentSchema>;
export type AdjustmentRequestInput = z.input<typeof adjustmentSchema>;

export const movementsQuerySchema = z.object({
  itemId: z.coerce.number().int().positive().optional(),
  kind: z.enum(MOVEMENT_KINDS).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export type MovementsQuery = z.input<typeof movementsQuerySchema>;

// ---------- sales and remittances ----------

export const saleSchema = z
  .object({
    department: z.enum(SALES_DEPARTMENTS, { error: 'Choose the bar or restaurant.' }),
    businessDate: isoDate().optional(),
    /** A product from stock (its stock goes down), or leave empty and describe the sale (e.g. a meal). */
    itemId: z.coerce.number().int().positive().optional(),
    description: z.string().trim().max(120).default(''),
    quantity: units('Quantity must be at least 1.'),
    unitPrice: money('Price must be 0 or more.'),
  })
  .refine((v) => v.itemId !== undefined || v.description.length > 0, {
    message: 'Choose a product, or describe what was sold.',
    path: ['description'],
  });
export type SaleRequest = z.output<typeof saleSchema>;
export type SaleRequestInput = z.input<typeof saleSchema>;

export const salesQuerySchema = z.object({
  department: z.enum(SALES_DEPARTMENTS).optional(),
  from: isoDate().optional(),
  to: isoDate().optional(),
});
export type SalesQuery = z.input<typeof salesQuerySchema>;

export const remittanceSchema = z.object({
  department: z.enum(REMITTING_DEPARTMENTS, { error: 'Choose a department.' }),
  businessDate: isoDate('Choose the day the money is for.'),
  amount: z.coerce
    .number({ error: 'Enter the amount handed in.' })
    .int('Enter a whole amount.')
    .min(1, 'Enter the amount handed in.')
    .max(10_000_000_000),
  method: z.enum(REMITTANCE_METHODS, { error: 'Choose how it was paid in.' }),
  note,
});
export type RemittanceRequest = z.output<typeof remittanceSchema>;
export type RemittanceRequestInput = z.input<typeof remittanceSchema>;

/** Correcting a remittance: everything except the department. */
export const remittanceEditSchema = remittanceSchema.omit({ department: true });
export type RemittanceEdit = z.output<typeof remittanceEditSchema>;
export type RemittanceEditInput = z.input<typeof remittanceEditSchema>;

export const remittancesQuerySchema = z.object({
  department: z.enum(REMITTING_DEPARTMENTS).optional(),
  status: z.enum(REMITTANCE_STATUSES).optional(),
});
export type RemittancesQuery = z.input<typeof remittancesQuerySchema>;

export const remittanceReviewSchema = z.object({
  status: z.enum(['confirmed', 'disputed'], { error: 'Confirm or query it.' }),
  reviewNote: note,
});
export type RemittanceReview = z.output<typeof remittanceReviewSchema>;
export type RemittanceReviewInput = z.input<typeof remittanceReviewSchema>;

export const financeQuerySchema = z.object({
  period: z.enum(FINANCE_PERIODS).default('day'),
  /** The last day to include (default: today). */
  end: isoDate().optional(),
});
export type FinanceQuery = z.input<typeof financeQuerySchema>;

export const messageUpdateSchema = z.object({ isRead: z.boolean() });

/** The first readable message from a validation error, for showing to people. */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid request.';
  return issue.message;
}
