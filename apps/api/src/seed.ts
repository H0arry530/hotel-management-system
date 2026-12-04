import crypto from 'node:crypto';
import type { StaffRole } from '@grandhaven/shared';
import type { Db } from './db.js';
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

const count = async (db: Db, table: string) =>
  (await db.one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${table}`))?.n ?? 0;

/**
 * Adds the sample room types if there are none, each with its room numbers: one floor per
 * type (101-110, 201-206, ...). Returns how many types were added.
 */
export async function seedRoomTypes(db: Db): Promise<number> {
  if ((await count(db, 'room_types')) > 0) return 0;
  await db.tx(async (tx) => {
    for (const [i, r] of SAMPLE_ROOMS.entries()) {
      const floor = i + 1;
      const type = await tx.one<{ id: number }>(
        `INSERT INTO room_types (name, description, price_per_night, capacity, image_url, amenities)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [r.name, r.description, r.price, r.capacity, r.image, JSON.stringify(r.amenities)],
      );
      for (let n = 1; n <= r.total; n++) {
        await tx.run('INSERT INTO rooms (number, room_type_id, floor) VALUES ($1, $2, $3)', [
          `${floor}${String(n).padStart(2, '0')}`,
          type!.id,
          floor,
        ]);
      }
    }
  });
  return SAMPLE_ROOMS.length;
}

export interface NewStaff {
  name: string;
  email: string;
  role: StaffRole;
  password: string;
}

// Hashing is deliberately slow; demo resets re-create the same accounts, so reuse their hashes.
const hashCache = new Map<string, string>();

/**
 * The stored hash for a seeded account. Demo accounts (public passwords) get a salt derived
 * from their email, so every server instance sharing the database writes the same hash, and
 * staff stay logged in across a demo reset (sessions are tied to the hash). Real accounts get
 * a random salt.
 */
function seedHash(email: string, password: string, stableSalt: boolean) {
  const key = `${stableSalt}\n${email}\n${password}`;
  let hash = hashCache.get(key);
  if (!hash) {
    const salt = stableSalt
      ? crypto.createHash('sha256').update(`grandhaven-demo:${email}`).digest().subarray(0, 16)
      : undefined;
    hash = hashPassword(password, salt);
    hashCache.set(key, hash);
  }
  return hash;
}

/** Adds staff accounts if there are none yet. Returns how many were added. */
export async function seedStaff(db: Db, staff: NewStaff[], { demo = false } = {}): Promise<number> {
  if ((await count(db, 'staff')) > 0) return 0;
  await db.tx(async (tx) => {
    for (const s of staff) {
      const email = s.email.toLowerCase();
      await tx.run('INSERT INTO staff (name, email, role, password_hash) VALUES ($1, $2, $3, $4)', [
        s.name,
        email,
        s.role,
        seedHash(email, s.password, demo),
      ]);
    }
  });
  return staff.length;
}
