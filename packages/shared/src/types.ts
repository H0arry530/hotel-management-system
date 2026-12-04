// Response shapes of the HTTP API. All fields are camelCase; dates are "YYYY-MM-DD",
// timestamps are ISO 8601 strings in UTC.
import type {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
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
  forecast: ForecastNight[];
}

export interface ApiErrorBody {
  error: string;
  /** Sent with some payment errors so the page can still show the booking. */
  booking?: PublicBooking;
}
