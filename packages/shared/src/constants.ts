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

/** Statuses the front desk can set by hand. Check-in and check-out have their own actions. */
export const MANUAL_STATUSES = ['confirmed', 'cancelled'] as const satisfies readonly BookingStatus[];

// ---------- departments ----------

export const DEPARTMENTS = ['reception', 'store', 'bar', 'restaurant'] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_LABELS: Record<Department, string> = {
  reception: 'Reception',
  store: 'Store',
  bar: 'Bar',
  restaurant: 'Restaurant',
};

/** Where stock is kept. Purchases arrive in the store and are issued to the bar or restaurant. */
export const STOCK_LOCATIONS = ['store', 'bar', 'restaurant'] as const;
export type StockLocation = (typeof STOCK_LOCATIONS)[number];

/** Departments that sell items over the counter. */
export const SALES_DEPARTMENTS = ['bar', 'restaurant'] as const satisfies readonly Department[];
export type SalesDepartment = (typeof SALES_DEPARTMENTS)[number];

/** Departments that take money and hand it in (remit) to accounts. */
export const REMITTING_DEPARTMENTS = ['reception', 'bar', 'restaurant'] as const satisfies readonly Department[];
export type RemittingDepartment = (typeof REMITTING_DEPARTMENTS)[number];

// ---------- stock ----------

export const MOVEMENT_KINDS = ['purchase', 'issue', 'sale', 'adjustment'] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

export const MOVEMENT_LABELS: Record<MovementKind, string> = {
  purchase: 'Bought in',
  issue: 'Issued',
  sale: 'Sold',
  adjustment: 'Adjusted',
};

export const STOCK_STATUSES = ['ok', 'low', 'out'] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  ok: 'In stock',
  low: 'Running low',
  out: 'Finished',
};

// ---------- money handed in ----------

export const REMITTANCE_METHODS = ['cash', 'pos', 'transfer'] as const;
export type RemittanceMethod = (typeof REMITTANCE_METHODS)[number];

export const REMITTANCE_METHOD_LABELS: Record<RemittanceMethod, string> = {
  cash: 'Cash',
  pos: 'POS',
  transfer: 'Bank transfer',
};

export const REMITTANCE_STATUSES = ['pending', 'confirmed', 'disputed'] as const;
export type RemittanceStatus = (typeof REMITTANCE_STATUSES)[number];

export const REMITTANCE_STATUS_LABELS: Record<RemittanceStatus, string> = {
  pending: 'Awaiting check',
  confirmed: 'Confirmed',
  disputed: 'Queried',
};

export const FINANCE_PERIODS = ['day', 'week', 'month'] as const;
export type FinancePeriod = (typeof FINANCE_PERIODS)[number];

// ---------- staff ----------

export const STAFF_ROLES = [
  'manager',
  'reception',
  'housekeeping',
  'storekeeper',
  'purchaser',
  'auditor',
  'bar',
  'restaurant',
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  manager: 'Manager',
  reception: 'Reception',
  housekeeping: 'Housekeeping',
  storekeeper: 'Storekeeper',
  purchaser: 'Purchaser',
  auditor: 'Auditor',
  bar: 'Bar',
  restaurant: 'Restaurant',
};

export const STAFF_ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  manager: 'Everything: rooms, rates, stock, finances and staff accounts.',
  reception: 'Bookings, check-in and check-out, payments, messages and reception remittances.',
  housekeeping: 'The room board: cleaning status and out-of-order rooms.',
  storekeeper: 'The store: products, issuing stock to the bar and restaurant, and stock counts.',
  purchaser: 'Buying stock into the store, and seeing what is low or finished.',
  auditor: 'Sees stock, sales, bookings and finances, and confirms or queries remittances.',
  bar: 'Bar sales and stock, and handing in the bar takings.',
  restaurant: 'Restaurant sales and stock, and handing in the restaurant takings.',
};

/** The department a role works in. Staff with one can only record sales and remittances for it. */
export const ROLE_DEPARTMENT: Partial<Record<StaffRole, Department>> = {
  reception: 'reception',
  storekeeper: 'store',
  purchaser: 'store',
  bar: 'bar',
  restaurant: 'restaurant',
};

// ---------- rooms ----------

export const HOUSEKEEPING_STATUSES = ['clean', 'inspected', 'dirty', 'out_of_order'] as const;
export type HousekeepingStatus = (typeof HOUSEKEEPING_STATUSES)[number];

export const HOUSEKEEPING_LABELS: Record<HousekeepingStatus, string> = {
  clean: 'Clean',
  inspected: 'Inspected',
  dirty: 'Needs cleaning',
  out_of_order: 'Out of order',
};

/** A guest can be given the room in these states. */
export const READY_STATUSES = ['clean', 'inspected'] as const satisfies readonly HousekeepingStatus[];
