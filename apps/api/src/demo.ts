// Sample data for demo mode, dated around today so every page has something to show:
// guests staying, arrivals and departures, room statuses, two weeks of stock history,
// bar and restaurant sales, and remittances (one of them short and queried).
import {
  addDays,
  todayIn,
  type BookingSource,
  type BookingStatus,
  type PaymentMethod,
  type PaymentStatus,
  type RemittingDepartment,
  type StaffRole,
  type StockLocation,
} from '@grandhaven/shared';
import { newReference } from './bookings.js';
import type { Config } from './config.js';
import type { Db } from './db.js';

const GUESTS: [string, string, string][] = [
  ['Adaeze Okafor', 'adaeze.okafor@example.com', '+234 803 555 0101'],
  ['Tunde Bakare', 'tunde.bakare@example.com', '+234 805 555 0102'],
  ['Ngozi Eze', 'ngozi.eze@example.com', '+234 806 555 0103'],
  ['Kwame Mensah', 'kwame.mensah@example.com', '+233 24 555 0104'],
  ['Fatima Bello', 'fatima.bello@example.com', '+234 809 555 0105'],
  ['Chinedu Obi', 'chinedu.obi@example.com', '+234 802 555 0106'],
  ['Sarah Johnson', 'sarah.johnson@example.com', '+44 7700 900107'],
  ['Emeka Nwosu', 'emeka.nwosu@example.com', '+234 807 555 0108'],
  ['Aisha Yusuf', 'aisha.yusuf@example.com', '+234 803 555 0109'],
  ['David Adeyemi', 'david.adeyemi@example.com', '+234 810 555 0110'],
  ['Zainab Lawal', 'zainab.lawal@example.com', '+234 813 555 0111'],
  ['Michael Etim', 'michael.etim@example.com', '+234 816 555 0112'],
];

interface DemoBooking {
  room: number; // index into room types, cheapest first
  offset: number; // check-in, days from today
  nights: number;
  rooms: number;
  guests: number;
  status: BookingStatus;
  pay: PaymentStatus;
  method: PaymentMethod;
  source: BookingSource;
  requests?: string;
}

const BOOKINGS: DemoBooking[] = [
  {
    room: 0,
    offset: -2,
    nights: 3,
    rooms: 1,
    guests: 1,
    status: 'checked_in',
    pay: 'paid',
    method: 'paystack',
    source: 'online',
  },
  {
    room: 1,
    offset: -1,
    nights: 3,
    rooms: 1,
    guests: 2,
    status: 'checked_in',
    pay: 'paid',
    method: 'pos',
    source: 'walk_in',
    requests: 'Late check-out if possible',
  },
  {
    room: 2,
    offset: -3,
    nights: 3,
    rooms: 1,
    guests: 4,
    status: 'checked_in',
    pay: 'unpaid',
    method: 'pay_at_hotel',
    source: 'online',
    requests: 'Extra towels please',
  },
  {
    room: 0,
    offset: 0,
    nights: 2,
    rooms: 1,
    guests: 2,
    status: 'confirmed',
    pay: 'paid',
    method: 'paystack',
    source: 'online',
    requests: 'Arriving around 6pm',
  },
  {
    room: 3,
    offset: 0,
    nights: 4,
    rooms: 1,
    guests: 2,
    status: 'confirmed',
    pay: 'unpaid',
    method: 'pay_at_hotel',
    source: 'online',
    requests: 'Airport pickup from Murtala Muhammed',
  },
  {
    room: 1,
    offset: 1,
    nights: 2,
    rooms: 2,
    guests: 4,
    status: 'confirmed',
    pay: 'paid',
    method: 'paystack',
    source: 'online',
  },
  {
    room: 0,
    offset: 2,
    nights: 5,
    rooms: 1,
    guests: 1,
    status: 'confirmed',
    pay: 'unpaid',
    method: 'pay_at_hotel',
    source: 'online',
  },
  {
    room: 2,
    offset: 4,
    nights: 3,
    rooms: 1,
    guests: 3,
    status: 'confirmed',
    pay: 'paid',
    method: 'transfer',
    source: 'walk_in',
    requests: 'Baby cot needed',
  },
  {
    room: 1,
    offset: 7,
    nights: 2,
    rooms: 1,
    guests: 2,
    status: 'confirmed',
    pay: 'paid',
    method: 'paystack',
    source: 'online',
    requests: 'Anniversary trip',
  },
  {
    room: 0,
    offset: 3,
    nights: 2,
    rooms: 1,
    guests: 1,
    status: 'pending_payment',
    pay: 'unpaid',
    method: 'paystack',
    source: 'online',
  },
  {
    room: 3,
    offset: 5,
    nights: 2,
    rooms: 1,
    guests: 2,
    status: 'cancelled',
    pay: 'unpaid',
    method: 'pay_at_hotel',
    source: 'online',
  },
  {
    room: 0,
    offset: -6,
    nights: 3,
    rooms: 1,
    guests: 2,
    status: 'checked_out',
    pay: 'paid',
    method: 'cash',
    source: 'walk_in',
  },
];

const MESSAGES: [string, string, string, string, 0 | 1][] = [
  [
    'Bola Akande',
    'bola.akande@example.com',
    '+234 803 555 0201',
    'Hello, do you have a conference room for about 20 people next month?',
    0,
  ],
  [
    'James Carter',
    'james.carter@example.com',
    '',
    'Is breakfast included with the Standard Room, and can I add it on?',
    0,
  ],
  [
    'Halima Musa',
    'halima.musa@example.com',
    '+234 806 555 0203',
    'Thank you for a lovely stay last week. The staff were wonderful!',
    1,
  ],
];

interface DemoItem {
  name: string;
  category: string;
  unit: string;
  reorder: number;
  cost: number;
  price: number;
  /** Sold over the counter here, between min and max a day. */
  sellAt?: { at: 'bar' | 'restaurant'; perDay: [number, number] };
  /** Used up here each week (written off as "used"). */
  useAt?: { at: 'restaurant'; perWeek: number };
  /** How the product should stand today. */
  end: 'ok' | 'low' | 'out';
}

const ITEMS: DemoItem[] = [
  {
    name: 'Star Lager',
    category: 'Beer',
    unit: 'bottle',
    reorder: 48,
    cost: 650,
    price: 1200,
    sellAt: { at: 'bar', perDay: [8, 20] },
    end: 'ok',
  },
  {
    name: 'Heineken',
    category: 'Beer',
    unit: 'bottle',
    reorder: 48,
    cost: 800,
    price: 1500,
    sellAt: { at: 'bar', perDay: [6, 16] },
    end: 'ok',
  },
  {
    name: 'Guinness Stout',
    category: 'Beer',
    unit: 'bottle',
    reorder: 36,
    cost: 850,
    price: 1500,
    sellAt: { at: 'bar', perDay: [4, 10] },
    end: 'low',
  },
  {
    name: 'Coca-Cola (50cl)',
    category: 'Soft drinks',
    unit: 'bottle',
    reorder: 48,
    cost: 350,
    price: 800,
    sellAt: { at: 'restaurant', perDay: [6, 14] },
    end: 'ok',
  },
  {
    name: 'Bottled water (75cl)',
    category: 'Soft drinks',
    unit: 'bottle',
    reorder: 60,
    cost: 180,
    price: 500,
    sellAt: { at: 'restaurant', perDay: [10, 22] },
    end: 'ok',
  },
  {
    name: 'Hennessy VS',
    category: 'Spirits',
    unit: 'bottle',
    reorder: 3,
    cost: 48000,
    price: 95000,
    sellAt: { at: 'bar', perDay: [0, 1] },
    end: 'out',
  },
  {
    name: 'Red wine (house)',
    category: 'Wine',
    unit: 'bottle',
    reorder: 12,
    cost: 7500,
    price: 18000,
    sellAt: { at: 'bar', perDay: [1, 3] },
    end: 'low',
  },
  {
    name: 'Rice (50kg bag)',
    category: 'Kitchen',
    unit: 'bag',
    reorder: 2,
    cost: 78000,
    price: 0,
    useAt: { at: 'restaurant', perWeek: 2 },
    end: 'ok',
  },
  {
    name: 'Vegetable oil (25L)',
    category: 'Kitchen',
    unit: 'keg',
    reorder: 1,
    cost: 52000,
    price: 0,
    useAt: { at: 'restaurant', perWeek: 1 },
    end: 'low',
  },
  {
    name: 'Frozen chicken',
    category: 'Kitchen',
    unit: 'kg',
    reorder: 20,
    cost: 4800,
    price: 0,
    useAt: { at: 'restaurant', perWeek: 30 },
    end: 'ok',
  },
  {
    name: 'Eggs',
    category: 'Kitchen',
    unit: 'crate',
    reorder: 4,
    cost: 5200,
    price: 0,
    useAt: { at: 'restaurant', perWeek: 6 },
    end: 'out',
  },
  { name: 'Toilet rolls', category: 'Housekeeping', unit: 'pack', reorder: 10, cost: 3800, price: 0, end: 'ok' },
  { name: 'Bath soap', category: 'Housekeeping', unit: 'carton', reorder: 2, cost: 14500, price: 0, end: 'low' },
];

/** Meals sold in the restaurant (not stock items: their ingredients are issued from the store). */
const MEALS: [string, number, [number, number]][] = [
  ['Jollof rice and chicken', 6500, [4, 12]],
  ['Pepper soup', 4500, [2, 8]],
  ['Club sandwich', 5000, [1, 5]],
];

/** A repeatable random number generator, so the demo looks the same after every reset. */
function rng(seed: number) {
  let x = seed;
  return (min: number, max: number) => {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    return min + (x % (max - min + 1));
  };
}

/** Noon in the hotel's day, as a timestamp (close enough for "when it happened"). */
const at = (day: string, hour = 12, minute = 0) =>
  new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);

/**
 * Adds the sample bookings, messages, stock history, sales and remittances, once. Room types,
 * rooms and staff must already exist.
 */
export async function seedDemoData(db: Db, config: Config, now: () => Date): Promise<void> {
  const existing = await db.one<{ n: number }>('SELECT COUNT(*)::int AS n FROM bookings');
  if ((existing?.n ?? 0) > 0) return;
  const types = await db.query<{ id: number; price_per_night: number }>(
    'SELECT id, price_per_night FROM room_types ORDER BY price_per_night',
  );
  if (types.length === 0) return;
  const staffRows = await db.query<{ id: number; role: StaffRole }>('SELECT id, role FROM staff ORDER BY id');
  const staffId = (role: StaffRole) => staffRows.find((s) => s.role === role)?.id ?? staffRows[0]?.id ?? null;
  const today = todayIn(config.hotel.timezone, now());
  const day = (offset: number) => addDays(today, offset);

  await db.tx(async (tx) => {
    // ---- bookings ----
    for (const [i, b] of BOOKINGS.entries()) {
      const type = types[b.room % types.length]!;
      const [name, email, phone] = GUESTS[i % GUESTS.length]!;
      const checkIn = day(b.offset);
      const checkOut = addDays(checkIn, b.nights);
      const bookedOn = day(Math.min(b.offset, 0) - 3 - (i % 5));
      const stayed = b.status === 'checked_in' || b.status === 'checked_out';
      // Paid at the desk on arrival, or online when booked.
      const paidAt =
        b.pay === 'paid' ? at(b.method === 'paystack' ? bookedOn : checkIn > today ? today : checkIn, 10, i) : null;
      const booking = await tx.one<{ id: number }>(
        `INSERT INTO bookings (reference, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out,
           nights, guests, rooms, total_amount, special_requests, status, payment_status, payment_method,
           paid_at, hold_expires_at, source, checked_in_at, checked_out_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
         RETURNING id`,
        [
          newReference(),
          type.id,
          name,
          email,
          phone,
          checkIn,
          checkOut,
          b.nights,
          b.guests,
          b.rooms,
          type.price_per_night * b.nights * b.rooms,
          b.requests ?? '',
          b.status,
          b.pay,
          b.method,
          paidAt,
          b.status === 'pending_payment' ? new Date(now().getTime() + config.holdMinutes * 60_000) : null,
          b.source,
          stayed ? at(checkIn, 14, 10 + i) : null,
          b.status === 'checked_out' ? at(checkOut, 11, 10 + i) : null,
          b.status === 'pending_payment' ? now() : at(bookedOn, 9, 10 + i),
        ],
      );
      if (stayed) {
        const free = await tx.query<{ id: number }>(
          `SELECT id FROM rooms WHERE room_type_id = $1 AND active AND housekeeping IN ('clean', 'inspected')
             AND id NOT IN (SELECT br.room_id FROM booking_rooms br JOIN bookings x ON x.id = br.booking_id
                            WHERE x.status = 'checked_in')
           ORDER BY number LIMIT $2`,
          [type.id, b.rooms],
        );
        for (const room of free) {
          await tx.run('INSERT INTO booking_rooms (booking_id, room_id) VALUES ($1, $2)', [booking!.id, room.id]);
        }
      }
    }

    // ---- the room board: rooms left to clean, one just inspected, one out of order ----
    for (const [number, status, note] of [
      ['105', 'dirty', 'Guest checked out this morning'],
      ['106', 'dirty', ''],
      ['202', 'inspected', 'Ready for arrival'],
      ['110', 'out_of_order', 'Air conditioning being repaired'],
    ] as const) {
      await tx.run(
        `UPDATE rooms SET housekeeping = $1, housekeeping_note = $2, housekeeping_updated_at = $3,
           housekeeping_updated_by = $4 WHERE number = $5`,
        [status, note, now(), staffId('housekeeping'), number],
      );
    }

    // ---- messages ----
    for (const m of MESSAGES) {
      await tx.run('INSERT INTO messages (name, email, phone, message, is_read) VALUES ($1, $2, $3, $4, $5)', [
        m[0],
        m[1],
        m[2],
        m[3],
        m[4] === 1,
      ]);
    }

    // ---- stock: two purchases and two issues per product, then daily sales and weekly use ----
    const rand = rng(20_261_204);
    const move = (
      itemId: number,
      kind: 'purchase' | 'issue' | 'sale' | 'adjustment',
      from: StockLocation | null,
      to: StockLocation | null,
      quantity: number,
      businessDate: string,
      extra: { unitCost?: number; unitPrice?: number; supplier?: string; note?: string; by?: StaffRole } = {},
    ) =>
      tx.one<{ id: number }>(
        `INSERT INTO stock_movements (item_id, kind, from_location, to_location, quantity, unit_cost, unit_price,
           supplier, note, business_date, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [
          itemId,
          kind,
          from,
          to,
          quantity,
          extra.unitCost ?? null,
          extra.unitPrice ?? null,
          extra.supplier ?? '',
          extra.note ?? '',
          businessDate,
          staffId(extra.by ?? 'storekeeper'),
          at(businessDate, kind === 'sale' ? 19 : 9, rand(0, 59)),
        ],
      );
    const SUPPLIERS: Record<string, string> = {
      Beer: 'Lagos Beverages Ltd',
      'Soft drinks': 'Lagos Beverages Ltd',
      Spirits: 'Prime Wines & Spirits',
      Wine: 'Prime Wines & Spirits',
      Kitchen: 'Mile 12 Market',
      Housekeeping: 'CleanPro Supplies',
    };

    for (const it of ITEMS) {
      const item = await tx.one<{ id: number }>(
        `INSERT INTO items (name, category, unit, reorder_level, cost_price, sale_price)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [it.name, it.category, it.unit, it.reorder, it.cost, it.price],
      );
      const id = item!.id;
      const daily = it.sellAt ? Array.from({ length: 13 }, () => rand(...it.sellAt!.perDay)) : [];
      const sold = daily.reduce((a, n) => a + n, 0);
      const used = it.useAt ? it.useAt.perWeek * 2 : 0;
      const broken = it.name === 'Star Lager' ? 2 : 0;
      const target =
        it.end === 'out' ? 0 : it.end === 'low' ? Math.max(1, Math.floor(it.reorder * 0.6)) : it.reorder * 3;
      const location = it.sellAt?.at ?? it.useAt?.at ?? null;
      const atLocation = location ? Math.floor(target / 2) : 0;
      const issued = location ? sold + used + broken + atLocation : 0;
      const bought = issued + (target - atLocation);
      const first = Math.ceil(bought * 0.6);
      const supplier = SUPPLIERS[it.category] ?? '';
      if (first > 0)
        await move(id, 'purchase', null, 'store', first, day(-14), { unitCost: it.cost, supplier, by: 'purchaser' });
      if (bought - first > 0) {
        await move(id, 'purchase', null, 'store', bought - first, day(-7), {
          unitCost: it.cost,
          supplier,
          by: 'purchaser',
        });
      }
      if (location && issued > 0) {
        const firstIssue = Math.ceil(issued / 2);
        await move(id, 'issue', 'store', location, firstIssue, day(-13));
        if (issued - firstIssue > 0) await move(id, 'issue', 'store', location, issued - firstIssue, day(-6));
      }
      for (const [d, qty] of daily.entries()) {
        if (qty === 0) continue;
        const businessDate = day(d - 13);
        const dept = it.sellAt!.at;
        const m = await move(id, 'sale', dept, null, qty, businessDate, { unitPrice: it.price, by: dept });
        await tx.run(
          `INSERT INTO sales (department, business_date, item_id, description, quantity, unit_price, total, movement_id,
             recorded_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [dept, businessDate, id, it.name, qty, it.price, qty * it.price, m!.id, staffId(dept), at(businessDate, 20)],
        );
      }
      if (it.useAt) {
        for (const d of [-7, -1]) {
          await move(id, 'adjustment', it.useAt.at, null, it.useAt.perWeek, day(d), {
            note: 'Used in the kitchen (weekly count)',
            by: 'storekeeper',
          });
        }
      }
      if (broken) await move(id, 'adjustment', 'bar', null, broken, day(-4), { note: '2 bottles broken in the bar' });
    }

    // ---- restaurant meals ----
    for (let d = -13; d <= -1; d++) {
      for (const [name, price, range] of MEALS) {
        const qty = rand(...range);
        await tx.run(
          `INSERT INTO sales (department, business_date, description, quantity, unit_price, total, recorded_by, created_at)
           VALUES ('restaurant', $1, $2, $3, $4, $5, $6, $7)`,
          [day(d), name, qty, price, qty * price, staffId('restaurant'), at(day(d), 21)],
        );
      }
    }

    // ---- remittances: each department hands in the day's takings the next morning ----
    const expected = await tx.query<{ department: RemittingDepartment; business_date: string; total: number }>(
      `SELECT department, business_date, SUM(total)::bigint AS total FROM sales GROUP BY department, business_date
       UNION ALL
       SELECT 'reception', to_char(paid_at AT TIME ZONE $1, 'YYYY-MM-DD'), SUM(total_amount)::bigint FROM bookings
       WHERE payment_status = 'paid' AND payment_method IN ('cash', 'pos', 'transfer') GROUP BY 2`,
      [config.hotel.timezone],
    );
    const yesterday = day(-1);
    for (const e of expected) {
      if (e.business_date >= today) continue; // today's takings are still coming in
      const short = e.department === 'bar' && e.business_date === day(-3) ? 5_000 : 0;
      const status = e.business_date === yesterday ? 'pending' : short ? 'disputed' : 'confirmed';
      const submitted = at(addDays(e.business_date, 1), 9, 15);
      await tx.run(
        `INSERT INTO remittances (department, business_date, amount, method, note, status, submitted_by, submitted_at,
           reviewed_by, reviewed_at, review_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          e.department,
          e.business_date,
          e.total - short,
          e.department === 'reception' ? 'transfer' : 'cash',
          '',
          status,
          staffId(e.department),
          submitted,
          status === 'pending' ? null : staffId('auditor'),
          status === 'pending' ? null : at(addDays(e.business_date, 1), 15),
          short ? 'Short by ₦5,000 against recorded bar sales. Bar to explain.' : '',
        ],
      );
    }
  });
}
