// Sample API data for UI tests.
import type { AdminBooking, DashboardStats, PublicBooking, RoomOffer, SiteConfig } from '../../shared/types';

export const siteConfig: SiteConfig = {
  hotel: {
    name: 'Grand Haven Hotel',
    tagline: 'Comfort, calm and great service',
    address: '12 Example Street, Lagos',
    email: 'reservations@example.com',
    phone: '+234 800 000 0000',
    whatsapp: '2348000000000',
    currency: 'NGN',
    checkInTime: '14:00',
    checkOutTime: '12:00',
    timezone: 'Africa/Lagos',
  },
  allowPayAtHotel: true,
  holdMinutes: 30,
  paymentSimulator: false,
  demo: false,
  demoLogin: null,
};

export const rooms: RoomOffer[] = [
  {
    id: 1,
    name: 'Standard Room',
    description: 'A cosy room with a queen bed.',
    pricePerNight: 45_000,
    capacity: 2,
    imageUrl: '',
    amenities: ['Queen bed', 'Free Wi-Fi'],
    available: 5,
    roomsNeeded: 1,
    canBook: true,
    totalForStay: 90_000,
  },
  {
    id: 2,
    name: 'Executive Suite',
    description: 'Our finest suite.',
    pricePerNight: 180_000,
    capacity: 3,
    imageUrl: '',
    amenities: ['King bed'],
    available: 0,
    roomsNeeded: 1,
    canBook: false,
    totalForStay: 360_000,
  },
];

export const booking: PublicBooking = {
  reference: 'HB-ABCD2345',
  roomName: 'Standard Room',
  roomImage: '',
  guestName: 'Ada Lovelace',
  guestEmail: 'ada@example.com',
  guestPhone: '+234 803 000 0000',
  checkIn: '2030-01-10',
  checkOut: '2030-01-12',
  nights: 2,
  guests: 2,
  rooms: 1,
  totalAmount: 90_000,
  specialRequests: '',
  status: 'confirmed',
  paymentStatus: 'unpaid',
  paymentMethod: 'pay_at_hotel',
  holdExpiresAt: null,
  createdAt: '2029-12-01T10:00:00.000Z',
};

export const adminBooking = (over: Partial<AdminBooking> = {}): AdminBooking => ({
  ...booking,
  id: 1,
  roomTypeId: 1,
  source: 'online',
  paidAt: null,
  adminNotes: '',
  updatedAt: '2029-12-01T10:00:00.000Z',
  ...over,
});

export const stats: DashboardStats = {
  today: '2030-01-10',
  totalRooms: 20,
  occupiedTonight: 5,
  occupancyPct: 25,
  arrivalsToday: 2,
  departuresToday: 1,
  inHouse: 3,
  pendingPayment: 1,
  revenueThisMonth: 1_200_000,
  outstandingBalance: 300_000,
  unreadMessages: 2,
  forecast: Array.from({ length: 14 }, (_, i) => ({
    date: `2030-01-${String(10 + i).padStart(2, '0')}`,
    occupied: 5 + (i % 4),
    total: 20,
  })),
};
