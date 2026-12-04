// Response shapes of the HTTP API. All fields are camelCase; dates are "YYYY-MM-DD",
// timestamps are ISO 8601 strings in UTC.
import type { BookingSource, BookingStatus, PaymentMethod, PaymentStatus } from './constants.js';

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
  /** Only set in demo mode while the public demo password is in use. */
  demoLogin: { email: string; password: string } | null;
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
  updatedAt: string;
}

export interface RoomType {
  id: number;
  name: string;
  description: string;
  pricePerNight: number;
  capacity: number;
  totalRooms: number;
  imageUrl: string;
  amenities: string[];
  active: boolean;
}

export interface AdminRoomType extends RoomType {
  availableTonight: number;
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
  forecast: ForecastNight[];
}

export interface ApiErrorBody {
  error: string;
  /** Sent with some payment errors so the page can still show the booking. */
  booking?: PublicBooking;
}
