// Sample API data for the staff app's tests.
import { addDays, STAFF_ROLES, todayIn } from '@grandhaven/shared';
import type {
  DepartmentFigures,
  FinanceBucket,
  FinancePeriod,
  FinanceReport,
  InventoryItem,
  InventoryResponse,
  Remittance,
  Sale,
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
  storekeeper: 'Sola Bello',
  purchaser: 'Chidi Nnamdi',
  auditor: 'Ifeoma Obi',
  bar: 'Tayo Lawal',
  restaurant: 'Amina Yusuf',
};

export const sessionStaff = (role: StaffRole = 'manager'): SessionStaff => ({
  id: STAFF_ROLES.indexOf(role) + 1,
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
  guestsInHouse: 7,
  roomsFreeTonight: 14,
  lowStockItems: 2,
  outOfStockItems: 1,
  remittedToday: 245_000,
  remittancesPending: 3,
  forecast: Array.from({ length: 14 }, (_, i) => ({
    date: `2030-01-${String(10 + i).padStart(2, '0')}`,
    occupied: 5 + (i % 4),
    total: 20,
  })),
};

export const inventoryItem = (over: Partial<InventoryItem> = {}): InventoryItem => ({
  id: 1,
  name: 'Star Lager',
  category: 'Drinks',
  unit: 'bottle',
  reorderLevel: 24,
  costPrice: 600,
  salePrice: 1_200,
  active: true,
  onHand: { store: 48, bar: 12, restaurant: 0 },
  total: 60,
  purchased: 120,
  issued: 40,
  sold: 58,
  adjusted: -2,
  status: 'ok',
  stockValue: 36_000,
  ...over,
});

export const inventory: InventoryResponse = {
  summary: {
    totalItems: 3,
    unitsOnHand: 70,
    unitsPurchased: 200,
    unitsSold: 90,
    outOfStock: 1,
    lowStock: 1,
    stockValue: 52_000,
    purchasesThisMonth: 180_000,
  },
  items: [
    inventoryItem(),
    inventoryItem({
      id: 2,
      name: 'Rice (50kg bag)',
      category: 'Kitchen',
      unit: 'bag',
      reorderLevel: 2,
      costPrice: 8_000,
      salePrice: 0,
      onHand: { store: 1, bar: 0, restaurant: 1 },
      total: 2,
      status: 'low',
      stockValue: 16_000,
    }),
    inventoryItem({
      id: 3,
      name: 'Red Wine',
      category: 'Drinks',
      unit: 'bottle',
      reorderLevel: 6,
      costPrice: 5_000,
      salePrice: 9_000,
      onHand: { store: 0, bar: 0, restaurant: 0 },
      total: 0,
      status: 'out',
      stockValue: 0,
    }),
  ],
};

export const remittance = (over: Partial<Remittance> = {}): Remittance => ({
  id: 1,
  department: 'bar',
  businessDate: iso(0),
  amount: 85_000,
  method: 'cash',
  note: '',
  status: 'pending',
  submittedById: 7, // the bar's demo staff member (see sessionStaff)
  submittedBy: 'Tayo Lawal',
  submittedAt: '2030-01-10T20:00:00.000Z',
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: '',
  editedBy: null,
  editedAt: null,
  originalAmount: null,
  ...over,
});

export const sale = (over: Partial<Sale> = {}): Sale => ({
  id: 1,
  department: 'bar',
  businessDate: iso(0),
  itemId: 1,
  description: 'Star Lager',
  quantity: 2,
  unitPrice: 1_200,
  total: 2_400,
  recordedBy: 'Tayo Lawal',
  createdAt: '2030-01-10T19:00:00.000Z',
  ...over,
});

const figures = (expected: number, remitted: number, pending = 0): DepartmentFigures => ({
  expected,
  remitted,
  pending,
  disputed: 0,
  variance: remitted + pending - expected,
});

export const financeReport = (period: FinancePeriod = 'day'): FinanceReport => {
  const bucket = (key: string, label: string, bar: DepartmentFigures): FinanceBucket => ({
    key,
    label,
    start: key,
    end: key,
    departments: { reception: figures(100_000, 100_000), bar, restaurant: figures(50_000, 50_000) },
    expected: 150_000 + bar.expected,
    remitted: 150_000 + bar.remitted,
    pending: bar.pending,
    disputed: 0,
    variance: bar.variance,
    onlinePayments: 75_000,
    purchases: 20_000,
    open: false,
  });
  const buckets = [
    bucket('2030-01-09', period === 'day' ? '9 Jan' : 'Week 2', figures(40_000, 40_000)),
    bucket('2030-01-10', period === 'day' ? '10 Jan' : 'Week 3', figures(60_000, 45_000)),
  ];
  return {
    period,
    buckets,
    totals: {
      start: '2030-01-09',
      end: '2030-01-10',
      departments: {
        reception: figures(200_000, 200_000),
        bar: figures(100_000, 85_000),
        restaurant: figures(100_000, 100_000),
      },
      expected: 400_000,
      remitted: 385_000,
      pending: 0,
      disputed: 0,
      variance: -15_000,
      onlinePayments: 150_000,
      purchases: 40_000,
      open: false,
    },
    stillToHandIn: 0,
  };
};
