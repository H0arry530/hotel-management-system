// Room types and rates, room numbers, and the housekeeping board.
import { Router } from 'express';
import { addDays, housekeepingUpdateSchema, roomSchema, roomTypeSchema, todayIn } from '@grandhaven/shared';
import type { AdminRoomType } from '@grandhaven/shared';
import type { AppContext } from '../context.js';
import { ROOM_TYPE_SELECT, type Db, type RoomRow, type RoomTypeWithCount } from '../db.js';
import { toRoom, toRoomType, type RoomBoardRow } from '../dto.js';
import { AppError, parse } from '../errors.js';
import { idParam } from './params.js';

const BOARD_SELECT = `SELECT r.*, t.name AS room_type_name, s.name AS updated_by_name,
    occ.id AS occupant_booking_id, occ.reference AS occupant_reference,
    occ.guest_name AS occupant_name, occ.check_out AS occupant_check_out
  FROM rooms r
  JOIN room_types t ON t.id = r.room_type_id
  LEFT JOIN staff s ON s.id = r.housekeeping_updated_by
  LEFT JOIN (
    SELECT br.room_id, b.id, b.reference, b.guest_name, b.check_out
    FROM booking_rooms br JOIN bookings b ON b.id = br.booking_id
    WHERE b.status = 'checked_in'
  ) occ ON occ.room_id = r.id`;

export function roomsRouter(ctx: AppContext): Router {
  const { config, db, inventory, auth, now } = ctx;
  const router = Router();
  const today = () => todayIn(config.hotel.timezone, now());
  const manage = auth.allow('rooms.manage');

  // ---------- room types ----------
  const getRoomType = (id: number) => db.one<RoomTypeWithCount>(`${ROOM_TYPE_SELECT} WHERE rt.id = $1`, [id]);

  router.get('/room-types', manage, async (_req, res) => {
    const day = today();
    const rows = await db.query<RoomTypeWithCount>(`${ROOM_TYPE_SELECT} ORDER BY rt.price_per_night`);
    const roomTypes = await Promise.all(
      rows.map(async (r): Promise<AdminRoomType> => ({
        ...toRoomType(r),
        roomCount: r.room_count,
        availableTonight: await inventory.roomsAvailable(db, r.id, day, addDays(day, 1)),
      })),
    );
    res.json({ roomTypes });
  });

  router.post('/room-types', manage, async (req, res) => {
    const f = parse(roomTypeSchema, req.body);
    const row = await db.one<{ id: number }>(
      `INSERT INTO room_types (name, description, price_per_night, capacity, image_url, amenities, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [f.name, f.description, f.pricePerNight, f.capacity, f.imageUrl, JSON.stringify(f.amenities), f.active],
    );
    res.status(201).json({ roomType: toRoomType((await getRoomType(row!.id))!) });
  });

  router.put('/room-types/:id', manage, async (req, res) => {
    const id = idParam(req.params.id);
    if (!(await getRoomType(id))) throw new AppError('Not found.', 404);
    const f = parse(roomTypeSchema, req.body);
    await db.run(
      `UPDATE room_types SET name = $1, description = $2, price_per_night = $3, capacity = $4,
         image_url = $5, amenities = $6, active = $7 WHERE id = $8`,
      [f.name, f.description, f.pricePerNight, f.capacity, f.imageUrl, JSON.stringify(f.amenities), f.active, id],
    );
    res.json({ roomType: toRoomType((await getRoomType(id))!) });
  });

  // ---------- rooms ----------
  const boardRow = async (id: number) => (await db.one<RoomBoardRow>(`${BOARD_SELECT} WHERE r.id = $1`, [id]))!;
  const isOccupied = async (q: Db, roomId: number) =>
    !!(await q.one(
      `SELECT 1 FROM booking_rooms br JOIN bookings b ON b.id = br.booking_id
       WHERE br.room_id = $1 AND b.status = 'checked_in'`,
      [roomId],
    ));
  const sellable = (r: Pick<RoomRow, 'active' | 'housekeeping'>) => r.active && r.housekeeping !== 'out_of_order';
  const lockRoom = async (q: Db, id: number) => {
    const room = await q.one<RoomRow>('SELECT * FROM rooms WHERE id = $1 FOR UPDATE', [id]);
    if (!room) throw new AppError('Not found.', 404);
    // Bookings for its type wait while we decide whether the room can be taken off sale.
    await q.one('SELECT id FROM room_types WHERE id = $1 FOR UPDATE', [room.room_type_id]);
    return room;
  };

  async function assertUniqueNumber(q: Db, number: string, exceptId = 0) {
    if (await q.one('SELECT 1 FROM rooms WHERE number = $1 AND id <> $2', [number, exceptId])) {
      throw new AppError(`There is already a room ${number}.`, 409);
    }
  }
  async function assertRoomType(q: Db, id: number) {
    if (!(await q.one('SELECT 1 FROM room_types WHERE id = $1', [id]))) throw new AppError('Choose a room type.', 400);
  }

  router.get('/rooms', auth.allow('rooms.view'), async (_req, res) => {
    const rows = await db.query<RoomBoardRow>(`${BOARD_SELECT} ORDER BY r.floor, length(r.number), r.number`);
    res.json({ rooms: rows.map(toRoom) });
  });

  router.post('/rooms', manage, async (req, res) => {
    const f = parse(roomSchema, req.body);
    await assertUniqueNumber(db, f.number);
    await assertRoomType(db, f.roomTypeId);
    const row = await db.one<{ id: number }>(
      'INSERT INTO rooms (number, room_type_id, floor, active) VALUES ($1, $2, $3, $4) RETURNING id',
      [f.number, f.roomTypeId, f.floor, f.active],
    );
    res.status(201).json({ room: toRoom(await boardRow(row!.id)) });
  });

  router.put('/rooms/:id', manage, async (req, res) => {
    const id = idParam(req.params.id);
    const f = parse(roomSchema, req.body);
    await db.tx(async (tx) => {
      const room = await lockRoom(tx, id);
      await assertUniqueNumber(tx, f.number, id);
      await assertRoomType(tx, f.roomTypeId);
      const leavesType = f.roomTypeId !== room.room_type_id || !f.active;
      if (leavesType && (await isOccupied(tx, id))) {
        throw new AppError(`A guest is staying in room ${room.number}. Check them out first.`, 409);
      }
      // Taking a sellable room away from its type must not leave that type overbooked.
      if (leavesType && sellable(room)) await inventory.assertCanRemoveRooms(tx, room.room_type_id, today());
      await tx.run('UPDATE rooms SET number = $1, room_type_id = $2, floor = $3, active = $4 WHERE id = $5', [
        f.number,
        f.roomTypeId,
        f.floor,
        f.active,
        id,
      ]);
    });
    res.json({ room: toRoom(await boardRow(id)) });
  });

  router.patch('/rooms/:id/housekeeping', auth.allow('housekeeping.update'), async (req, res) => {
    const id = idParam(req.params.id);
    const { status, note } = parse(housekeepingUpdateSchema, req.body);
    await db.tx(async (tx) => {
      const room = await lockRoom(tx, id);
      if (status === 'out_of_order' && room.housekeeping !== 'out_of_order') {
        if (await isOccupied(tx, id)) {
          throw new AppError(`A guest is staying in room ${room.number}. Move or check them out first.`, 409);
        }
        if (sellable(room)) await inventory.assertCanRemoveRooms(tx, room.room_type_id, today());
      }
      await tx.run(
        `UPDATE rooms SET housekeeping = $1, housekeeping_note = $2, housekeeping_updated_at = $3,
           housekeeping_updated_by = $4 WHERE id = $5`,
        [status, note, now(), res.locals.staff?.id ?? null, id],
      );
    });
    res.json({ room: toRoom(await boardRow(id)) });
  });

  return router;
}
