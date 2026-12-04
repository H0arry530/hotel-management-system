export const BOOKING_STATUSES = [
  'pending_payment',
  'confirmed',
  'checked_in',
  'checked_out',
  'cancelled',
  'expired',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ['paystack', 'pay_at_hotel', 'cash', 'transfer', 'pos'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Methods the front desk can record for a walk-in or phone booking. */
export const DESK_PAYMENT_METHODS = [
  'cash',
  'pos',
  'transfer',
  'pay_at_hotel',
] as const satisfies readonly PaymentMethod[];

export const BOOKING_SOURCES = ['online', 'walk_in'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const BOOKING_VIEWS = ['upcoming', 'arrivals', 'inhouse', 'departures'] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number];

export const STATUS_LABELS: Record<BookingStatus, string> = {
  pending_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  paystack: 'Online (Paystack)',
  pay_at_hotel: 'Pay at hotel',
  cash: 'Cash',
  transfer: 'Bank transfer',
  pos: 'POS',
};

export const BOOKING_VIEW_LABELS: Record<BookingView, string> = {
  upcoming: 'Upcoming',
  arrivals: 'Arriving today',
  inhouse: 'In house',
  departures: 'Departing today',
};

export const MAX_NIGHTS = 60;
export const MAX_ROOMS_PER_BOOKING = 10;
export const MAX_GUESTS_PER_BOOKING = 40;
