// Sample API data for the staff app's tests.
import { addDays, todayIn } from '@grandhaven/shared';
import type {
  AdminBooking,
  DashboardStats,
  Room,
  SessionStaff,
  SiteConfig,
  StaffMember,
  StaffRole,
} from '@grandhaven/shared';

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
  demoResetHours: null,
  demoAccounts: null,
};

const NAMES: Record<StaffRole, string> = {
  manager: 'Morayo Adebayo',
  reception: 'Femi Okoro',
  housekeeping: 'Grace Udo',
};

export const sessionStaff = (role: StaffRole = 'manager'): SessionStaff => ({
  id: { manager: 1, reception: 2, housekeeping: 3 }[role],
  name: NAMES[role],
  email: `${role}@example.com`,
  role,
});

export const staffMember = (role: StaffRole, over: Partial<StaffMember> = {}): StaffMember => ({
  ...sessionStaff(role),
  active: true,
  createdAt: '2029-12-01T10:00:00.000Z',
  lastLoginAt: null,
  ...over,
});

/** Days from the hotel's "today" (the real date in Lagos), so check-in buttons show for arrivals. */
const iso = (offset: number) => addDays(todayIn('Africa/Lagos'), offset);

export const adminBooking = (over: Partial<AdminBooking> = {}): AdminBooking => ({
  reference: 'HB-ABCD2345',
  roomName: 'Standard Room',
  roomImage: '',
  guestName: 'Ada Lovelace',
  guestEmail: 'ada@example.com',
  guestPhone: '+234 803 000 0000',
  checkIn: iso(0),
  checkOut: iso(2),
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
  id: 1,
  roomTypeId: 1,
  source: 'online',
  paidAt: null,
  adminNotes: '',
  assignedRooms: [],
  checkedInAt: null,
  checkedOutAt: null,
  updatedAt: '2029-12-01T10:00:00.000Z',
  ...over,
});

export const room = (over: Partial<Room> = {}): Room => ({
  id: 1,
  number: '101',
  floor: 1,
  roomTypeId: 1,
  roomTypeName: 'Standard Room',
  active: true,
  housekeeping: 'clean',
  housekeepingNote: '',
  housekeepingUpdatedAt: null,
  housekeepingUpdatedBy: null,
  occupant: null,
  ...over,
});

export const rooms: Room[] = [
  room(),
  room({ id: 2, number: '102', housekeeping: 'dirty', housekeepingNote: 'Guest checked out' }),
  room({
    id: 3,
    number: '103',
    occupant: { bookingId: 9, reference: 'HB-ZZZZ2345', guestName: 'Tunde Bakare', checkOut: iso(1) },
  }),
  room({ id: 4, number: '104', housekeeping: 'inspected' }),
  room({ id: 5, number: '201', floor: 2, roomTypeId: 2, roomTypeName: 'Deluxe Room', housekeeping: 'out_of_order' }),
];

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
  roomsToClean: 1,
  roomsOutOfOrder: 1,
  forecast: Array.from({ length: 14 }, (_, i) => ({
    date: `2030-01-${String(10 + i).padStart(2, '0')}`,
    occupied: 5 + (i % 4),
    total: 20,
  })),
};
