import crypto from 'node:crypto';
// Staff roles, check-in/out with room numbers, housekeeping, room setup, staff accounts, demo reset.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { createDemoControl } from './setup.js';
import { appFor, createHarness, STAFF_EMAILS, STAFF_PASSWORD } from './test/harness.js';

/** A confirmed booking arriving today, for `rooms` rooms of the type. */
type Harness = Awaited<ReturnType<typeof createHarness>>;

function arrivingToday(h: Harness, roomTypeId: number, rooms = 1) {
  return h.ctx.bookings.create(
    { ...h.guest(roomTypeId, { checkIn: h.day(0), checkOut: h.day(2), rooms, guests: rooms }), paymentMethod: 'cash' },
    { source: 'walk_in' },
  );
}

describe('staff sessions and roles', () => {
  it('logs staff in with their own accounts and reports who is logged in', async () => {
    const h = await createHarness();
    const agent = await h.staff('reception');
    const { body } = await agent.get('/api/admin/me').expect(200);
    expect(body.staff).toMatchObject({ email: STAFF_EMAILS.reception, role: 'reception', name: 'Test Reception' });
    await agent.post('/api/admin/logout').send({}).expect(200);
    expect((await agent.get('/api/admin/me').expect(200)).body.staff).toBeNull();
  });

  it('limits each role to its own work', async () => {
    const h = await createHarness();
    const housekeeping = await h.staff('housekeeping');
    await housekeeping.get('/api/admin/rooms').expect(200);
    await housekeeping.get('/api/admin/bookings').expect(403);
    await housekeeping.get('/api/admin/stats').expect(403);
    await housekeeping.get('/api/admin/messages').expect(403);

    const reception = await h.staff('reception');
    await reception.get('/api/admin/bookings').expect(200);
    await reception.get('/api/admin/stats').expect(200);
    await reception.get('/api/admin/staff').expect(403);
    await reception.get('/api/admin/room-types').expect(403);
    const denied = await reception
      .post('/api/admin/rooms')
      .send({ number: '999', roomTypeId: 1, floor: 9 })
      .expect(403);
    expect(denied.body.error).toMatch(/role/);

    const manager = await h.admin();
    await manager.get('/api/admin/staff').expect(200);
  });

  it('counts only failed logins toward the limit', async () => {
    const h = await createHarness();
    for (let i = 0; i < 12; i++) await h.staff('reception'); // 12 good logins: never limited
    for (let i = 0; i < 10; i++) {
      await h.api().post('/api/admin/login').send({ email: STAFF_EMAILS.reception, password: 'nope' }).expect(401);
    }
    await h
      .api()
      .post('/api/admin/login')
      .send({ email: STAFF_EMAILS.reception, password: STAFF_PASSWORD })
      .expect(429);
  });

  it('ends sessions when an account is switched off or its password changes', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const reception = await h.staff('reception');
    const { body } = await manager.get('/api/admin/staff').expect(200);
    const id = body.staff.find((s: { role: string }) => s.role === 'reception').id as number;

    await manager.patch(`/api/admin/staff/${id}`).send({ password: 'a-new-password' }).expect(200);
    await reception.get('/api/admin/bookings').expect(401);

    const again = request.agent(h.app);
    await again
      .post('/api/admin/login')
      .send({ email: STAFF_EMAILS.reception, password: 'a-new-password' })
      .expect(200);
    await manager.patch(`/api/admin/staff/${id}`).send({ active: false }).expect(200);
    await again.get('/api/admin/bookings').expect(401);
    const off = await h
      .api()
      .post('/api/admin/login')
      .send({ email: STAFF_EMAILS.reception, password: 'a-new-password' })
      .expect(401);
    expect(off.body.error).toMatch(/switched off/);
  });
});

describe('check-in and check-out', () => {
  it('gives the guest specific rooms, then marks them for cleaning at check-out', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 3 });
    const [r1, r2] = await h.roomIds(rt);
    const b = await arrivingToday(h, rt, 2);
    const desk = await h.staff('reception');

    const wrongCount = await desk
      .post(`/api/admin/bookings/${b.id}/check-in`)
      .send({ roomIds: [r1] })
      .expect(400);
    expect(wrongCount.body.error).toMatch(/Choose 2 rooms/);

    const { body } = await desk
      .post(`/api/admin/bookings/${b.id}/check-in`)
      .send({ roomIds: [r2, r1] })
      .expect(200);
    expect(body.booking).toMatchObject({ status: 'checked_in', assignedRooms: [{ number: '101' }, { number: '102' }] });
    expect(body.booking.checkedInAt).toEqual(expect.any(String));

    const board = (await desk.get('/api/admin/rooms').expect(200)).body.rooms;
    expect(board.find((r: { id: number }) => r.id === r1).occupant).toMatchObject({ reference: b.reference });

    // Checked-in stays only move on through check-out.
    await desk.patch(`/api/admin/bookings/${b.id}`).send({ status: 'cancelled' }).expect(409);

    const out = await desk.post(`/api/admin/bookings/${b.id}/check-out`).send({}).expect(200);
    expect(out.body.booking).toMatchObject({
      status: 'checked_out',
      assignedRooms: [{ number: '101' }, { number: '102' }],
    });
    const after = (await desk.get('/api/admin/rooms').expect(200)).body.rooms;
    expect(after.filter((r: { housekeeping: string }) => r.housekeeping === 'dirty')).toHaveLength(2);
    expect(after.find((r: { id: number }) => r.id === r1)).toMatchObject({
      occupant: null,
      housekeepingUpdatedBy: 'Test Reception',
    });
  });

  it('refuses rooms that are dirty, taken, or of another type', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 2 });
    const other = await h.makeRoomType({ total: 1 });
    const [r1, r2] = await h.roomIds(rt);
    const first = await arrivingToday(h, rt);
    const second = await arrivingToday(h, rt);
    const desk = await h.admin();

    await desk
      .post(`/api/admin/bookings/${first.id}/check-in`)
      .send({ roomIds: [r1] })
      .expect(200);
    const taken = await desk
      .post(`/api/admin/bookings/${second.id}/check-in`)
      .send({ roomIds: [r1] })
      .expect(409);
    expect(taken.body.error).toMatch(/already has a guest/);

    const wrongType = await desk
      .post(`/api/admin/bookings/${second.id}/check-in`)
      .send({ roomIds: [(await h.roomIds(other))[0]] })
      .expect(400);
    expect(wrongType.body.error).toMatch(/is not a Test Room 1/);

    await desk.patch(`/api/admin/rooms/${r2}/housekeeping`).send({ status: 'dirty' }).expect(200);
    const dirty = await desk
      .post(`/api/admin/bookings/${second.id}/check-in`)
      .send({ roomIds: [r2] })
      .expect(409);
    expect(dirty.body.error).toMatch(/Needs cleaning/);
    await desk.patch(`/api/admin/rooms/${r2}/housekeeping`).send({ status: 'inspected' }).expect(200);
    await desk
      .post(`/api/admin/bookings/${second.id}/check-in`)
      .send({ roomIds: [r2] })
      .expect(200);
  });

  it('only checks in confirmed bookings, from the arrival day', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 2 });
    const [r1] = await h.roomIds(rt);
    const later = await h.ctx.bookings.create({ ...h.guest(rt), paymentMethod: 'cash' }, { source: 'walk_in' });
    const unpaid = await h.ctx.bookings.create(h.guest(rt, { checkIn: h.day(0) }), { source: 'online' });
    const desk = await h.admin();
    const early = await desk
      .post(`/api/admin/bookings/${later.id}/check-in`)
      .send({ roomIds: [r1] })
      .expect(409);
    expect(early.body.error).toMatch(/starts on/);
    const pending = await desk
      .post(`/api/admin/bookings/${unpaid.id}/check-in`)
      .send({ roomIds: [r1] })
      .expect(409);
    expect(pending.body.error).toMatch(/awaiting online payment/);
    await desk.post(`/api/admin/bookings/${later.id}/check-out`).send({}).expect(409);
  });
});

describe('housekeeping and room setup', () => {
  it('lets housekeeping update a room, recording who did it', async () => {
    const h = await createHarness();
    const [room] = await h.roomIds(await h.makeRoomType());
    const hk = await h.staff('housekeeping');
    const { body } = await hk
      .patch(`/api/admin/rooms/${room}/housekeeping`)
      .send({ status: 'dirty', note: 'Spill on carpet' })
      .expect(200);
    expect(body.room).toMatchObject({
      housekeeping: 'dirty',
      housekeepingNote: 'Spill on carpet',
      housekeepingUpdatedBy: 'Test Housekeeping',
    });
    await hk.patch(`/api/admin/rooms/${room}/housekeeping`).send({ status: 'sparkly' }).expect(400);
  });

  it('takes out-of-order rooms off sale, but not rooms that are needed or occupied', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 2 });
    const [r1, r2] = await h.roomIds(rt);
    const manager = await h.admin();

    await manager.patch(`/api/admin/rooms/${r2}/housekeeping`).send({ status: 'out_of_order' }).expect(200);
    expect(await h.ctx.inventory.roomsAvailable(h.db, rt, h.day(1), h.day(3))).toBe(1);
    await manager.patch(`/api/admin/rooms/${r2}/housekeeping`).send({ status: 'clean' }).expect(200);

    // Both rooms booked on the same night: neither can go out of order.
    await h.ctx.bookings.create(
      { ...h.guest(rt, { rooms: 2, guests: 2 }), paymentMethod: 'cash' },
      { source: 'walk_in' },
    );
    const needed = await manager
      .patch(`/api/admin/rooms/${r1}/housekeeping`)
      .send({ status: 'out_of_order' })
      .expect(409);
    expect(needed.body.error).toMatch(/2 rooms of this type are booked/);

    const guest = await arrivingToday(h, await h.makeRoomType());
    const [occupied] = await h.roomIds(guest.room_type_id);
    await manager
      .post(`/api/admin/bookings/${guest.id}/check-in`)
      .send({ roomIds: [occupied] })
      .expect(200);
    const busy = await manager
      .patch(`/api/admin/rooms/${occupied}/housekeeping`)
      .send({ status: 'out_of_order' })
      .expect(409);
    expect(busy.body.error).toMatch(/A guest is staying/);
  });

  it('adds and edits room numbers, keeping them unique and bookings covered', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 1 });
    const manager = await h.admin();
    const { body } = await manager
      .post('/api/admin/rooms')
      .send({ number: 'b-12', roomTypeId: rt, floor: 2 })
      .expect(201);
    expect(body.room).toMatchObject({ number: 'B-12', floor: 2, housekeeping: 'clean', roomTypeName: 'Test Room 1' });
    expect(await h.ctx.inventory.sellableRooms(h.db, rt)).toBe(2);

    await manager.post('/api/admin/rooms').send({ number: '101', roomTypeId: rt, floor: 1 }).expect(409);
    await manager.post('/api/admin/rooms').send({ number: '1 01', roomTypeId: rt, floor: 1 }).expect(400);

    await h.ctx.bookings.create(
      { ...h.guest(rt, { rooms: 2, guests: 2 }), paymentMethod: 'cash' },
      { source: 'walk_in' },
    );
    const off = await manager
      .put(`/api/admin/rooms/${body.room.id}`)
      .send({ number: 'B-12', roomTypeId: rt, floor: 2, active: false })
      .expect(409);
    expect(off.body.error).toMatch(/booked/);
    await manager
      .put(`/api/admin/rooms/${body.room.id}`)
      .send({ number: 'B-14', roomTypeId: rt, floor: 3 })
      .expect(200);
  });
});

describe('staff accounts', () => {
  it('lets a manager add staff, and keeps at least one manager', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const created = await manager
      .post('/api/admin/staff')
      .send({ name: 'Bisi', email: 'Bisi@Hotel.test', role: 'reception', password: 'long-enough' })
      .expect(201);
    expect(created.body.staff).toMatchObject({ email: 'bisi@hotel.test', role: 'reception', active: true });
    expect(created.body.staff).not.toHaveProperty('passwordHash');
    await manager
      .post('/api/admin/staff')
      .send({ name: 'Bisi', email: 'bisi@hotel.test', role: 'reception', password: 'long-enough' })
      .expect(409);
    await manager
      .post('/api/admin/staff')
      .send({ name: 'Short', email: 'short@hotel.test', role: 'reception', password: 'short' })
      .expect(400);

    const me = (await manager.get('/api/admin/me')).body.staff.id as number;
    const self = await manager.patch(`/api/admin/staff/${me}`).send({ role: 'reception' }).expect(409);
    expect(self.body.error).toMatch(/your own manager access/);

    // A second manager may demote the first, but not the last one standing.
    const second = created.body.staff.id as number;
    await manager.patch(`/api/admin/staff/${second}`).send({ role: 'manager' }).expect(200);
    const other = request.agent(h.app);
    await other.post('/api/admin/login').send({ email: 'bisi@hotel.test', password: 'long-enough' }).expect(200);
    await other.patch(`/api/admin/staff/${me}`).send({ active: false }).expect(200);
    const last = await other.patch(`/api/admin/staff/${second}`).send({ role: 'reception' }).expect(409);
    expect(last.body.error).toMatch(/your own manager access/);
  });
});

describe('demo reset', () => {
  const demoConfig = () => loadConfig({ DEMO_MODE: 'true', HOTEL_TIMEZONE: 'Africa/Lagos' });

  it('puts the sample data back, keeping staff logged in', async () => {
    const { app, ctx } = await appFor(demoConfig());
    const agent = request.agent(app);
    await agent.post('/api/admin/login').send({ email: 'demo@example.com', password: 'demo1234' }).expect(200);
    const before = (await agent.get('/api/admin/bookings').expect(200)).body.bookings.length as number;
    await agent.post('/api/contact').send({ name: 'Visitor', email: 'v@example.com', message: 'Just testing' });
    await agent.post('/api/admin/room-types').send({ name: 'Extra', pricePerNight: 1000, capacity: 1 }).expect(201);

    await agent.post('/api/admin/demo/reset').send({}).expect(200);
    expect((await agent.get('/api/admin/bookings').expect(200)).body.bookings).toHaveLength(before);
    expect((await agent.get('/api/admin/room-types').expect(200)).body.roomTypes).toHaveLength(4);
    expect((await agent.get('/api/admin/messages').expect(200)).body.messages).toHaveLength(3);
    expect(await ctx.demo?.seededAt()).toBeInstanceOf(Date);
  });

  it('resets on its own once the data is older than the interval, keeping the time in the database', async () => {
    let clock = new Date();
    const { ctx } = await appFor(demoConfig(), { now: () => clock });
    await ctx.db.run('DELETE FROM messages');
    expect(await ctx.demo!.resetIfDue()).toBe(false);
    clock = new Date(clock.getTime() + 25 * 60 * 60 * 1000);
    expect(await ctx.demo!.resetIfDue()).toBe(true);
    expect((await ctx.db.one<{ n: number }>('SELECT COUNT(*)::int AS n FROM messages'))?.n).toBe(3);
    // A second instance sharing the database sees the fresh reset and leaves it alone.
    const other = createDemoControl({ db: ctx.db, config: ctx.config, now: () => clock });
    expect(await other.resetIfDue()).toBe(false);
  });

  it('gives demo accounts the same password hash on every server, so a reset keeps everyone logged in', async () => {
    const { ctx } = await appFor(demoConfig());
    const row = await ctx.db.one<{ password_hash: string }>(
      `SELECT password_hash FROM staff WHERE email = 'demo@example.com'`,
    );
    const salt = crypto.createHash('sha256').update('grandhaven-demo:demo@example.com').digest().subarray(0, 16);
    expect(row?.password_hash.split(':')[1]).toBe(salt.toString('base64url'));
    // Real (non-demo) accounts keep a random salt.
    const h = await createHarness();
    const manager = await h.db.one<{ password_hash: string }>(`SELECT password_hash FROM staff WHERE role = 'manager'`);
    const stableForManager = crypto
      .createHash('sha256')
      .update(`grandhaven-demo:${STAFF_EMAILS.manager}`)
      .digest()
      .subarray(0, 16);
    expect(manager?.password_hash.split(':')[1]).not.toBe(stableForManager.toString('base64url'));
  });

  it('is for managers only, and only in demo mode', async () => {
    const reception = request.agent((await appFor(demoConfig())).app);
    await reception.post('/api/admin/login').send({ email: 'reception@example.com', password: 'demo1234' }).expect(200);
    await reception.post('/api/admin/demo/reset').send({}).expect(403);
    const h = await createHarness();
    await (await h.admin()).post('/api/admin/demo/reset').send({}).expect(404);
  });
});
