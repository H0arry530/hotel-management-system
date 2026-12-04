// Sample bookings and messages for demo mode, dated around today so the dashboard always
// has guests staying, arrivals, departures and upcoming stays.
import type { BookingSource, BookingStatus, PaymentMethod, PaymentStatus } from '@grandhaven/shared';
import { addDays, todayIn } from '@grandhaven/shared';
import { newReference } from './bookings.js';
import { toSqlTime } from './db.js';
import type { AppContext } from './context.js';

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

/**
 * Adds the sample bookings and messages, once. Room types and rooms must already exist.
 * Guests in house are given rooms, and a few rooms get a housekeeping status, so every page
 * of the staff app has something to show.
 */
export function seedDemoData({ db, config, now }: Pick<AppContext, 'db' | 'config' | 'now'>): void {
  const existing = db.prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM bookings').get()?.n ?? 0;
  if (existing > 0) return;
  const types = db
    .prepare<[], { id: number; price_per_night: number }>(
      'SELECT id, price_per_night FROM room_types ORDER BY price_per_night',
    )
    .all();
  if (types.length === 0) return;

  const today = todayIn(config.hotel.timezone, now());
  const hold = toSqlTime(new Date(now().getTime() + config.holdMinutes * 60_000));
  const insert = db.prepare(
    `INSERT INTO bookings (reference, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out,
       nights, guests, rooms, total_amount, special_requests, status, payment_status, payment_method,
       paid_at, hold_expires_at, source, checked_in_at, checked_out_at, created_at)
     VALUES (@reference, @roomTypeId, @name, @email, @phone, @checkIn, @checkOut, @nights, @guests, @rooms,
       @total, @requests, @status, @pay, @method, @paidAt, @hold, @source, @checkedInAt, @checkedOutAt, @createdAt)`,
  );
  // Rooms of a type, lowest number first, that no guest is staying in.
  const freeRooms = db.prepare<[number], { id: number }>(
    `SELECT id FROM rooms WHERE room_type_id = ? AND active = 1 AND housekeeping IN ('clean', 'inspected')
       AND id NOT IN (SELECT br.room_id FROM booking_rooms br JOIN bookings b ON b.id = br.booking_id
                      WHERE b.status = 'checked_in')
     ORDER BY number`,
  );
  const assign = db.prepare('INSERT INTO booking_rooms (booking_id, room_id) VALUES (?, ?)');
  const setRoom = db.prepare(
    `UPDATE rooms SET housekeeping = @status, housekeeping_note = @note, housekeeping_updated_at = @at WHERE number = @number`,
  );
  const stamp = toSqlTime(now());

  db.transaction(() => {
    BOOKINGS.forEach((b, i) => {
      const type = types[b.room % types.length]!;
      const [name, email, phone] = GUESTS[i % GUESTS.length]!;
      const checkIn = addDays(today, b.offset);
      const checkOut = addDays(checkIn, b.nights);
      const bookedOn = addDays(today, Math.min(b.offset, 0) - 3 - (i % 5));
      const stayed = b.status === 'checked_in' || b.status === 'checked_out';
      const { lastInsertRowid: bookingId } = insert.run({
        reference: newReference(),
        roomTypeId: type.id,
        name,
        email,
        phone,
        checkIn,
        checkOut,
        nights: b.nights,
        guests: b.guests,
        rooms: b.rooms,
        total: type.price_per_night * b.nights * b.rooms,
        requests: b.requests ?? '',
        status: b.status,
        pay: b.pay,
        method: b.method,
        paidAt: b.pay === 'paid' ? now().toISOString() : null,
        hold: b.status === 'pending_payment' ? hold : null,
        source: b.source,
        checkedInAt: stayed ? `${checkIn} 14:${String(10 + i).padStart(2, '0')}:00` : null,
        checkedOutAt: b.status === 'checked_out' ? `${checkOut} 11:${String(10 + i).padStart(2, '0')}:00` : null,
        createdAt:
          b.status === 'pending_payment' ? toSqlTime(now()) : `${bookedOn} 10:${String(10 + i).padStart(2, '0')}:00`,
      });
      if (stayed) {
        for (const room of freeRooms.all(type.id).slice(0, b.rooms)) assign.run(bookingId, room.id);
      }
    });

    // The room board: a room left to clean after a check-out, one just inspected, one out of order.
    for (const [number, status, note] of [
      ['105', 'dirty', 'Guest checked out this morning'],
      ['106', 'dirty', ''],
      ['202', 'inspected', 'Ready for arrival'],
      ['110', 'out_of_order', 'Air conditioning being repaired'],
    ] as const) {
      setRoom.run({ number, status, note, at: stamp });
    }
    const msg = db.prepare('INSERT INTO messages (name, email, phone, message, is_read) VALUES (?, ?, ?, ?, ?)');
    for (const m of MESSAGES) msg.run(...m);
  })();
}
