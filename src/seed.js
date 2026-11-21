// Adds sample room types if none exist. Run: npm run seed
const { db } = require('./db');

function seed({ quiet = false } = {}) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM room_types').get().n;
  if (count > 0) {
    if (!quiet) console.log(`Room types already exist (${count}); nothing to seed.`);
    return;
  }
  const insert = db.prepare(
    `INSERT INTO room_types (name, description, price_per_night, capacity, total_rooms, image_url, amenities)
     VALUES (@name, @description, @price, @capacity, @total, @image, @amenities)`
  );
  const rooms = [
    {
      name: 'Standard Room',
      description: 'A cosy, well-lit room with a queen bed, work desk and en-suite shower. Ideal for solo travellers and couples.',
      price: 45000, capacity: 2, total: 10,
      image: 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1200&q=70',
      amenities: ['Queen bed', 'Free Wi-Fi', 'Air conditioning', 'Smart TV', 'En-suite shower'],
    },
    {
      name: 'Deluxe Room',
      description: 'Extra space, a king bed and a seating area with city views. Breakfast for two included.',
      price: 75000, capacity: 2, total: 6,
      image: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1200&q=70',
      amenities: ['King bed', 'Breakfast included', 'Free Wi-Fi', 'Mini fridge', 'City view'],
    },
    {
      name: 'Family Suite',
      description: 'Two bedrooms and a lounge, perfect for families or small groups. Sleeps up to four.',
      price: 120000, capacity: 4, total: 3,
      image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=1200&q=70',
      amenities: ['2 bedrooms', 'Lounge', 'Breakfast included', 'Free Wi-Fi', 'Bathtub'],
    },
    {
      name: 'Executive Suite',
      description: 'Our finest suite: a separate living room, workspace, premium bath and airport pickup.',
      price: 180000, capacity: 3, total: 2,
      image: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=1200&q=70',
      amenities: ['King bed', 'Living room', 'Airport pickup', 'Breakfast included', 'Bathtub'],
    },
  ];
  db.transaction(() => {
    for (const r of rooms) insert.run({ ...r, amenities: JSON.stringify(r.amenities) });
  })();
  if (!quiet) console.log(`Seeded ${rooms.length} room types.`);
}

if (require.main === module) seed();
module.exports = seed;
