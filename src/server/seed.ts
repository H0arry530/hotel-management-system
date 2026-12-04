import type { DB } from './db.js';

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

/** Adds sample room types if there are none. Returns how many were added. */
export function seedRoomTypes(db: DB): number {
  const count = db.prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM room_types').get()?.n ?? 0;
  if (count > 0) return 0;
  const insert = db.prepare(
    `INSERT INTO room_types (name, description, price_per_night, capacity, total_rooms, image_url, amenities)
     VALUES (@name, @description, @price, @capacity, @total, @image, @amenities)`,
  );
  db.transaction(() => {
    for (const r of SAMPLE_ROOMS) insert.run({ ...r, amenities: JSON.stringify(r.amenities) });
  })();
  return SAMPLE_ROOMS.length;
}
