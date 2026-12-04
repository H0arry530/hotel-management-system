import type { StaffRole } from '@grandhaven/shared';
import type { DB } from './db.js';
import { hashPassword } from './passwords.js';

const SAMPLE_ROOMS = [
  {
    name: 'Standard Room',
    description:
      'A cosy, well-lit room with a queen bed, work desk and en-suite shower. Ideal for solo travellers and couples.',
    price: 45000,
    capacity: 2,
    total: 10,
    image: 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1400&q=75',
    amenities: ['Queen bed', 'Free Wi-Fi', 'Air conditioning', 'Smart TV', 'En-suite shower'],
  },
  {
    name: 'Deluxe Room',
    description: 'Extra space, a king bed and a seating area with city views. Breakfast for two included.',
    price: 75000,
    capacity: 2,
    total: 6,
    image: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1400&q=75',
    amenities: ['King bed', 'Breakfast included', 'Free Wi-Fi', 'Mini fridge', 'City view'],
  },
  {
    name: 'Family Suite',
    description: 'Two bedrooms and a lounge, perfect for families or small groups. Sleeps up to four.',
    price: 120000,
    capacity: 4,
    total: 3,
    image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=1400&q=75',
    amenities: ['2 bedrooms', 'Lounge', 'Breakfast included', 'Free Wi-Fi', 'Bathtub'],
  },
  {
    name: 'Executive Suite',
    description: 'Our finest suite: a separate living room, workspace, premium bath and airport pickup.',
    price: 180000,
    capacity: 3,
    total: 2,
    image: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=1400&q=75',
    amenities: ['King bed', 'Living room', 'Airport pickup', 'Breakfast included', 'Bathtub'],
  },
];

const count = (db: DB, table: string) =>
  db.prepare<[], { n: number }>(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0;

/**
 * Adds the sample room types if there are none, each with its room numbers: one floor per
 * type (101-110, 201-206, ...). Returns how many types were added.
 */
export function seedRoomTypes(db: DB): number {
  if (count(db, 'room_types') > 0) return 0;
  const insertType = db.prepare(
    `INSERT INTO room_types (name, description, price_per_night, capacity, image_url, amenities)
     VALUES (@name, @description, @price, @capacity, @image, @amenities)`,
  );
  const insertRoom = db.prepare('INSERT INTO rooms (number, room_type_id, floor) VALUES (?, ?, ?)');
  db.transaction(() => {
    SAMPLE_ROOMS.forEach((r, i) => {
      const floor = i + 1;
      const typeId = insertType.run({ ...r, amenities: JSON.stringify(r.amenities) }).lastInsertRowid;
      for (let n = 1; n <= r.total; n++) insertRoom.run(`${floor}${String(n).padStart(2, '0')}`, typeId, floor);
    });
  })();
  return SAMPLE_ROOMS.length;
}

export interface NewStaff {
  name: string;
  email: string;
  role: StaffRole;
  password: string;
}

// Hashing is deliberately slow; demo resets re-create the same accounts, so reuse their hashes.
// Same hash = same session signature, so staff stay logged in across a demo reset.
const hashCache = new Map<string, string>();
function cachedHash(email: string, password: string) {
  const key = `${email}\n${password}`;
  let hash = hashCache.get(key);
  if (!hash) {
    hash = hashPassword(password);
    hashCache.set(key, hash);
  }
  return hash;
}

/** Adds staff accounts if there are none yet. Returns how many were added. */
export function seedStaff(db: DB, staff: NewStaff[]): number {
  if (count(db, 'staff') > 0) return 0;
  const insert = db.prepare('INSERT INTO staff (name, email, role, password_hash) VALUES (?, ?, ?, ?)');
  db.transaction(() => {
    for (const s of staff) {
      const email = s.email.toLowerCase();
      insert.run(s.name, email, s.role, cachedHash(email, s.password));
    }
  })();
  return staff.length;
}
