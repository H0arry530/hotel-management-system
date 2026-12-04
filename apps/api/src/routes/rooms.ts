// Room types and rates, room numbers, and the housekeeping board.
import { Router } from 'express';
import { addDays, housekeepingUpdateSchema, roomSchema, roomTypeSchema, todayIn } from '@grandhaven/shared';
import type { AdminRoomType } from '@grandhaven/shared';
import type { AppContext } from '../context.js';
import { ROOM_TYPE_SELECT, toSqlTime, type RoomRow, type RoomTypeWithCount } from '../db.js';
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
  const getRoomType = (id: number) =>
    db.prepare<[number], RoomTypeWithCount>(`${ROOM_TYPE_SELECT} WHERE rt.id = ?`).get(id);

  router.get('/room-types', manage, (_req, res) => {
    const day = today();
    const roomTypes = db
      .prepare<[], RoomTypeWithCount>(`${ROOM_TYPE_SELECT} ORDER BY rt.price_per_night`)
      .all()
      .map((r): AdminRoomType => ({
        ...toRoomType(r),
        roomCount: r.room_count,
        availableTonight: inventory.roomsAvailable(r.id, day, addDays(day, 1)),
      }));
    res.json({ roomTypes });
  });

  router.post('/room-types', manage, (req, res) => {
    const f = parse(roomTypeSchema, req.body);
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO room_types (name, description, price_per_night, capacity, image_url, amenities, active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        f.name,
        f.description,
        f.pricePerNight,
        f.capacity,
        f.imageUrl,
        JSON.stringify(f.amenities),
        f.active ? 1 : 0,
      );
    res.status(201).json({ roomType: toRoomType(getRoomType(lastInsertRowid)!) });
  });

  router.put('/room-types/:id', manage, (req, res) => {
    const id = idParam(req.params.id);
    if (!getRoomType(id)) throw new AppError('Not found.', 404);
    const f = parse(roomTypeSchema, req.body);
    db.prepare(
      `UPDATE room_types SET name = ?, description = ?, price_per_night = ?, capacity = ?,
         image_url = ?, amenities = ?, active = ? WHERE id = ?`,
    ).run(
      f.name,
      f.description,
      f.pricePerNight,
      f.capacity,
      f.imageUrl,
      JSON.stringify(f.amenities),
      f.active ? 1 : 0,
      id,
    );
    res.json({ roomType: toRoomType(getRoomType(id)!) });
  });

  // ---------- rooms ----------
  const getRoom = (id: number) => db.prepare<[number], RoomRow>('SELECT * FROM rooms WHERE id = ?').get(id);
  const boardRow = (id: number) => db.prepare<[number], RoomBoardRow>(`${BOARD_SELECT} WHERE r.id = ?`).get(id)!;
  const isOccupied = (roomId: number) =>
    !!db
      .prepare(
        `SELECT 1 FROM booking_rooms br JOIN bookings b ON b.id = br.booking_id
         WHERE br.room_id = ? AND b.status = 'checked_in'`,
      )
      .get(roomId);
  const sellable = (r: Pick<RoomRow, 'active' | 'housekeeping'>) => r.active === 1 && r.housekeeping !== 'out_of_order';

  function assertUniqueNumber(number: string, exceptId = 0) {
    const clash = db.prepare('SELECT 1 FROM rooms WHERE number = ? AND id != ?').get(number, exceptId);
    if (clash) throw new AppError(`There is already a room ${number}.`, 409);
  }
  function assertRoomType(id: number) {
    if (!db.prepare('SELECT 1 FROM room_types WHERE id = ?').get(id)) throw new AppError('Choose a room type.', 400);
  }

  router.get('/rooms', auth.allow('rooms.view'), (_req, res) => {
    const rows = db.prepare<[], RoomBoardRow>(`${BOARD_SELECT} ORDER BY r.floor, length(r.number), r.number`).all();
    res.json({ rooms: rows.map(toRoom) });
  });

  router.post('/rooms', manage, (req, res) => {
    const f = parse(roomSchema, req.body);
    assertUniqueNumber(f.number);
    assertRoomType(f.roomTypeId);
    const { lastInsertRowid } = db
      .prepare('INSERT INTO rooms (number, room_type_id, floor, active) VALUES (?, ?, ?, ?)')
      .run(f.number, f.roomTypeId, f.floor, f.active ? 1 : 0);
    res.status(201).json({ room: toRoom(boardRow(lastInsertRowid)) });
  });

  router.put('/rooms/:id', manage, (req, res) => {
    const id = idParam(req.params.id);
    const room = getRoom(id);
    if (!room) throw new AppError('Not found.', 404);
    const f = parse(roomSchema, req.body);
    assertUniqueNumber(f.number, id);
    assertRoomType(f.roomTypeId);
    const leavesType = f.roomTypeId !== room.room_type_id || !f.active;
    if (leavesType && isOccupied(id)) {
      throw new AppError(`A guest is staying in room ${room.number}. Check them out first.`, 409);
    }
    db.transaction(() => {
      // Taking a sellable room away from its type must not leave that type overbooked.
      if (leavesType && sellable(room)) inventory.assertCanRemoveRooms(room.room_type_id, today());
      db.prepare('UPDATE rooms SET number = ?, room_type_id = ?, floor = ?, active = ? WHERE id = ?').run(
        f.number,
        f.roomTypeId,
        f.floor,
        f.active ? 1 : 0,
        id,
      );
    })();
    res.json({ room: toRoom(boardRow(id)) });
  });

  router.patch('/rooms/:id/housekeeping', auth.allow('housekeeping.update'), (req, res) => {
    const id = idParam(req.params.id);
    const room = getRoom(id);
    if (!room) throw new AppError('Not found.', 404);
    const { status, note } = parse(housekeepingUpdateSchema, req.body);
    db.transaction(() => {
      if (status === 'out_of_order' && room.housekeeping !== 'out_of_order') {
        if (isOccupied(id)) {
          throw new AppError(`A guest is staying in room ${room.number}. Move or check them out first.`, 409);
        }
        if (sellable(room)) inventory.assertCanRemoveRooms(room.room_type_id, today());
      }
      db.prepare(
        `UPDATE rooms SET housekeeping = ?, housekeeping_note = ?, housekeeping_updated_at = ?,
           housekeeping_updated_by = ? WHERE id = ?`,
      ).run(status, note, toSqlTime(now()), res.locals.staff?.id ?? null, id);
    })();
    res.json({ room: toRoom(boardRow(id)) });
  });

  return router;
}
