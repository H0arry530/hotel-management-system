// Sample bookings and messages for demo mode, dated around today so the dashboard
// always has guests staying, arrivals, departures and upcoming stays.
const { db, todayLocal, addDays, nightsBetween, newReference, sqlNow } = require('./db');
const config = require('./config');

const GUESTS = [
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

// [room type index, check-in offset, nights, rooms, guests, status, payment status, method, source, requests]
const BOOKINGS = [
  [0, -2, 3, 1, 1, 'checked_in', 'paid', 'paystack', 'online', ''],
  [1, -1, 3, 1, 2, 'checked_in', 'paid', 'pos', 'walk_in', 'Late check-out if possible'],
  [2, -3, 3, 1, 4, 'checked_in', 'unpaid', 'pay_at_hotel', 'online', 'Extra towels please'], // leaves today
  [0, 0, 2, 1, 2, 'confirmed', 'paid', 'paystack', 'online', 'Arriving around 6pm'],
  [3, 0, 4, 1, 2, 'confirmed', 'unpaid', 'pay_at_hotel', 'online', 'Airport pickup from Murtala Muhammed'],
  [1, 1, 2, 2, 4, 'confirmed', 'paid', 'paystack', 'online', ''],
  [0, 2, 5, 1, 1, 'confirmed', 'unpaid', 'pay_at_hotel', 'online', ''],
  [2, 4, 3, 1, 3, 'confirmed', 'paid', 'transfer', 'walk_in', 'Baby cot needed'],
  [1, 7, 2, 1, 2, 'confirmed', 'paid', 'paystack', 'online', 'Anniversary trip'],
  [0, 3, 2, 1, 1, 'pending_payment', 'unpaid', 'paystack', 'online', ''],
  [3, 5, 2, 1, 2, 'cancelled', 'unpaid', 'pay_at_hotel', 'online', ''],
  [0, -6, 3, 1, 2, 'checked_out', 'paid', 'cash', 'walk_in', ''],
];

const MESSAGES = [
  ['Bola Akande', 'bola.akande@example.com', '+234 803 555 0201', 'Hello, do you have a conference room for about 20 people next month?', 0],
  ['James Carter', 'james.carter@example.com', '', 'Is breakfast included with the Standard Room, and can I add it on?', 0],
  ['Halima Musa', 'halima.musa@example.com', '+234 806 555 0203', 'Thank you for a lovely stay last week. The staff were wonderful!', 1],
];

function seedDemo() {
  if (db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n > 0) return;
  const types = db.prepare('SELECT id, price_per_night FROM room_types ORDER BY price_per_night').all();
  if (!types.length) return;

  const today = todayLocal();
  const insert = db.prepare(
    `INSERT INTO bookings (reference, room_type_id, guest_name, guest_email, guest_phone, check_in, check_out,
       nights, guests, rooms, total_amount, special_requests, status, payment_status, payment_method,
       paid_at, hold_expires_at, source, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  const hold = new Date(Date.now() + config.holdMinutes * 60000).toISOString().replace('T', ' ').slice(0, 19);

  db.transaction(() => {
    BOOKINGS.forEach(([ti, offset, nights, rooms, guests, status, pay, method, source, requests], i) => {
      const type = types[ti % types.length];
      const [name, email, phone] = GUESTS[i % GUESTS.length];
      const checkIn = addDays(today, offset);
      const checkOut = addDays(checkIn, nights);
      const created = `${addDays(today, Math.min(offset, 0) - 3 - (i % 5))} 10:${String(10 + i).padStart(2, '0')}:00`;
      insert.run(
        newReference(), type.id, name, email, phone, checkIn, checkOut, nightsBetween(checkIn, checkOut),
        guests, rooms, type.price_per_night * nights * rooms, requests, status, pay, method,
        pay === 'paid' ? new Date().toISOString() : null,
        status === 'pending_payment' ? hold : null,
        source, status === 'pending_payment' ? sqlNow() : created
      );
    });
    const msg = db.prepare('INSERT INTO messages (name, email, phone, message, is_read) VALUES (?,?,?,?,?)');
    for (const m of MESSAGES) msg.run(...m);
  })();
}

module.exports = seedDemo;
