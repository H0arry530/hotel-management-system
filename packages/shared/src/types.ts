// Response shapes of the HTTP API. All fields are camelCase; dates are "YYYY-MM-DD",
// timestamps are ISO 8601 strings in UTC.
import type {
  BookingSource,
  BookingStatus,
  FinancePeriod,
  HousekeepingStatus,
  MovementKind,
  PaymentMethod,
  PaymentStatus,
  RemittanceMethod,
  RemittanceStatus,
  RemittingDepartment,
  SalesDepartment,
  StaffRole,
  StockLocation,
  StockStatus,
} from './constants.js';

export interface HotelInfo {
  name: string;
  tagline: string;
  address: string;
  email: string;
  phone: string;
  /** International format, digits only, e.g. "2348031234567". */
  whatsapp: string;
  currency: string;
  checkInTime: string;
  checkOutTime: string;
  timezone: string;
}

export interface SiteConfig {
  hotel: HotelInfo;
  allowPayAtHotel: boolean;
  holdMinutes: number;
  paymentSimulator: boolean;
  demo: boolean;
  /** Demo mode only: the sample data is put back this often. */
  demoResetHours: number | null;
  /** Demo mode only, while the public demo passwords are in use: one login per staff role. */
  demoAccounts: DemoAccount[] | null;
}

export interface DemoAccount {
  role: StaffRole;
  name: string;
  email: string;
  password: string;
}

export interface RoomOffer {
  id: number;
  name: string;
  description: string;
  pricePerNight: number;
  capacity: number;
  imageUrl: string;
  amenities: string[];
  /** Rooms free for the searched dates; null when no dates were given. */
  available: number | null;
  /** Rooms needed to fit the searched number of guests. */
  roomsNeeded: number;
  canBook: boolean;
  totalForStay: number | null;
}

export interface RoomsResponse {
  nights: number | null;
  rooms: RoomOffer[];
}

export interface Quote {
  nights: number;
  available: number;
  total: number;
}

export interface PublicBooking {
  reference: string;
  roomName: string;
  roomImage: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  rooms: number;
  totalAmount: number;
  specialRequests: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  holdExpiresAt: string | null;
  createdAt: string;
}

export interface CreateBookingResponse {
  booking: PublicBooking;
  /** Where to send the guest to pay; null for pay-at-hotel, or if the payment page could not be opened. */
  paymentUrl: string | null;
}

export interface AdminBooking extends PublicBooking {
  id: number;
  roomTypeId: number;
  source: BookingSource;
  paidAt: string | null;
  adminNotes: string;
  /** Rooms given to the guest at check-in (kept after check-out, for the record). */
  assignedRooms: AssignedRoom[];
  checkedInAt: string | null;
  checkedOutAt: string | null;
  updatedAt: string;
}

export interface AssignedRoom {
  id: number;
  number: string;
}

export interface RoomType {
  id: number;
  name: string;
  description: string;
  pricePerNight: number;
  capacity: number;
  /** Rooms of this type that can be sold: active and not out of order. */
  totalRooms: number;
  imageUrl: string;
  amenities: string[];
  active: boolean;
}

export interface AdminRoomType extends RoomType {
  availableTonight: number;
  /** All room numbers of this type, including inactive and out-of-order ones. */
  roomCount: number;
}

export interface RoomOccupant {
  bookingId: number;
  reference: string;
  guestName: string;
  checkOut: string;
}

/** One physical room, as shown on the room board. */
export interface Room {
  id: number;
  number: string;
  floor: number;
  roomTypeId: number;
  roomTypeName: string;
  active: boolean;
  housekeeping: HousekeepingStatus;
  housekeepingNote: string;
  /** Who last changed the cleaning status, and when. */
  housekeepingUpdatedAt: string | null;
  housekeepingUpdatedBy: string | null;
  /** The guest staying in the room now, if any. */
  occupant: RoomOccupant | null;
}

export interface StaffMember {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

/** The logged-in staff member. */
export interface SessionStaff {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
}

export interface SessionResponse {
  staff: SessionStaff | null;
}

export interface RoomAvailability {
  id: number;
  name: string;
  pricePerNight: number;
  capacity: number;
  available: number;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  phone: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ForecastNight {
  date: string;
  occupied: number;
  total: number;
}

export interface DashboardStats {
  today: string;
  totalRooms: number;
  occupiedTonight: number;
  occupancyPct: number;
  arrivalsToday: number;
  departuresToday: number;
  inHouse: number;
  pendingPayment: number;
  revenueThisMonth: number;
  outstandingBalance: number;
  unreadMessages: number;
  roomsToClean: number;
  roomsOutOfOrder: number;
  /** Guests staying tonight (people, not bookings). */
  guestsInHouse: number;
  /** Rooms that can still be sold for tonight. */
  roomsFreeTonight: number;
  /** Products running low and finished (all stock locations together). */
  lowStockItems: number;
  outOfStockItems: number;
  /** Money handed in today, and remittances waiting to be checked. */
  remittedToday: number;
  remittancesPending: number;
  forecast: ForecastNight[];
}

// ---------- stock ----------

export type StockByLocation = Record<StockLocation, number>;

export interface InventoryItem {
  id: number;
  name: string;
  category: string;
  /** e.g. "bottle", "crate", "kg". */
  unit: string;
  /** At or below this many units in total, the product is "running low". */
  reorderLevel: number;
  costPrice: number;
  salePrice: number;
  active: boolean;
  /** Units in each location now. */
  onHand: StockByLocation;
  /** Units in all locations together. */
  total: number;
  /** Lifetime totals from the stock history. */
  purchased: number;
  issued: number;
  sold: number;
  /** Net of all adjustments (negative: written off). */
  adjusted: number;
  status: StockStatus;
  /** total × costPrice */
  stockValue: number;
}

export interface InventorySummary {
  /** Products in the list (active ones). */
  totalItems: number;
  unitsOnHand: number;
  unitsPurchased: number;
  unitsSold: number;
  /** Products with nothing left anywhere. */
  outOfStock: number;
  /** Products at or below their reorder level (but not finished). */
  lowStock: number;
  /** Value of stock on hand at cost. */
  stockValue: number;
  /** Spent on stock this month. */
  purchasesThisMonth: number;
}

export interface InventoryResponse {
  summary: InventorySummary;
  items: InventoryItem[];
}

/** One line of the stock history. */
export interface StockMovement {
  id: number;
  itemId: number;
  itemName: string;
  unit: string;
  kind: MovementKind;
  from: StockLocation | null;
  to: StockLocation | null;
  quantity: number;
  unitCost: number | null;
  unitPrice: number | null;
  supplier: string;
  note: string;
  businessDate: string;
  createdBy: string | null;
  createdAt: string;
}

// ---------- sales and remittances ----------

export interface Sale {
  id: number;
  department: SalesDepartment;
  businessDate: string;
  itemId: number | null;
  /** The product name, or the description typed in. */
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  recordedBy: string | null;
  createdAt: string;
}

export interface Remittance {
  id: number;
  department: RemittingDepartment;
  businessDate: string;
  amount: number;
  method: RemittanceMethod;
  note: string;
  status: RemittanceStatus;
  submittedById: number | null;
  submittedBy: string | null;
  submittedAt: string;
  /** Set once it has been corrected after handing in. */
  editedBy: string | null;
  editedAt: string | null;
  /** The amount first handed in, if an edit changed it. */
  originalAmount: number | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string;
}

export interface DepartmentFigures {
  /** What should have been handed in: recorded sales (bar, restaurant) or desk payments (reception). */
  expected: number;
  /** Remittances confirmed by an auditor or manager. */
  remitted: number;
  /** Remittances not yet checked. */
  pending: number;
  /** Remittances queried (handed in, but the amount or details are being checked). */
  disputed: number;
  /** Everything handed in (confirmed, awaiting check or queried) − expected. Negative: money missing. */
  variance: number;
}

export interface FinanceBucket extends DepartmentFigures {
  /** "2026-12-04", "2026-W49" or "2026-12". */
  key: string;
  label: string;
  /** First and last day covered (YYYY-MM-DD). */
  start: string;
  end: string;
  departments: Record<RemittingDepartment, DepartmentFigures>;
  /** Paid online by guests (no cash to hand in). */
  onlinePayments: number;
  /** Spent buying stock. */
  purchases: number;
  /** The period includes today, so takings may still be coming in. */
  open: boolean;
}

export interface FinanceReport {
  period: FinancePeriod;
  /** Oldest first: 14 days, 12 weeks or 12 months. */
  buckets: FinanceBucket[];
  /** Sums of all buckets, except `variance`, which only counts closed periods (money truly missing). */
  totals: Omit<FinanceBucket, 'key' | 'label'>;
  /** Not yet handed in for the open period (today's takings). */
  stillToHandIn: number;
}

export interface ApiErrorBody {
  error: string;
  /** Sent with some payment errors so the page can still show the booking. */
  booking?: PublicBooking;
}
