import { describe, expect, it } from 'vitest';
import { createHarness, paid } from './test/harness.js';

describe('public API', () => {
  it('serves site settings without the simulator by default', async () => {
    const h = await createHarness();
    const res = await h.api().get('/api/config').expect(200);
    expect(res.body).toMatchObject({
      paymentSimulator: false,
      demo: false,
      demoAccounts: null,
      demoResetHours: null,
      hotel: { currency: 'NGN' },
    });
  });

  it('lists rooms with availability and the stay total', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 2, capacity: 2, price: 20_000 });
    await h.makeRoomType({ active: false });
    const res = await h
      .api()
      .get('/api/rooms')
      .query({ checkIn: h.day(1), checkOut: h.day(3), guests: 3 })
      .expect(200);
    expect(res.body.nights).toBe(2);
    expect(res.body.rooms).toEqual([
      expect.objectContaining({ id: rt, available: 2, roomsNeeded: 2, canBook: true, totalForStay: 80_000 }),
    ]);
  });

  it('explains invalid searches', async () => {
    const h = await createHarness();
    const res = await h
      .api()
      .get('/api/rooms')
      .query({ checkIn: h.day(3), checkOut: h.day(1) })
      .expect(400);
    expect(res.body.error).toMatch(/at least one day after/);
  });

  it('creates a booking and returns where to pay', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType();
    const res = await h.api().post('/api/bookings').send(h.guest(rt)).expect(201);
    expect(res.body.booking).toMatchObject({
      status: 'pending_payment',
      paymentMethod: 'paystack',
      totalAmount: 20_000,
    });
    expect(res.body.booking).not.toHaveProperty('id');
    expect(res.body.paymentUrl).toMatch(/^https:\/\/checkout\.test\/HB-[A-Z0-9]{8}-[0-9a-f]{6}$/);
  });

  it('validates booking details with readable messages', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType();
    const res = await h
      .api()
      .post('/api/bookings')
      .send(h.guest(rt, { email: 'not-an-email' }))
      .expect(400);
    expect(res.body.error).toBe('Please enter a valid email address.');
  });

  it('looks a booking up only with the matching email', async () => {
    const h = await createHarness();
    const { body } = await h
      .api()
      .post('/api/bookings')
      .send(h.guest(await h.makeRoomType()))
      .expect(201);
    const { reference, guestEmail } = body.booking;
    await h.api().get(`/api/bookings/${reference}`).query({ email: 'someone@else.com' }).expect(404);
    const ok = await h
      .api()
      .get(`/api/bookings/${reference.toLowerCase()}`)
      .query({ email: guestEmail.toUpperCase() })
      .expect(200);
    expect(ok.body.booking.reference).toBe(reference);
  });

  it('caps online bookings per IP', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 20 });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await h.api().post('/api/bookings').send(h.guest(rt))).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('stores contact messages', async () => {
    const h = await createHarness();
    await h
      .api()
      .post('/api/contact')
      .send({ name: 'Ada', email: 'ada@example.com', message: 'Hello there' })
      .expect(201);
    await h.api().post('/api/contact').send({ name: 'Ada', email: 'ada@example.com', message: 'Hi' }).expect(400);
    expect(h.sent.map((m) => m.kind)).toEqual(['contactReceived']);
  });

  it('answers unknown API paths and bad JSON with JSON errors', async () => {
    const h = await createHarness();
    await h.api().get('/api/nope').expect(404, { error: 'Not found.' });
    const res = await h.api().post('/api/contact').set('Content-Type', 'application/json').send('{bad').expect(400);
    expect(res.body.error).toBe('Invalid JSON.');
  });
});

describe('payments', () => {
  async function pendingBooking(h: Awaited<ReturnType<typeof createHarness>>) {
    const { body } = await h
      .api()
      .post('/api/bookings')
      .send(h.guest(await h.makeRoomType()))
      .expect(201);
    const b = await h.ctx.bookings.getByRef(body.booking.reference);
    return b!;
  }

  it('confirms a booking paid through an older checkout (return page and webhook)', async () => {
    const h = await createHarness();
    const b = await pendingBooking(h);
    const oldRef = `${b.reference}-111111`;
    h.payments.onVerify(async (ref) => {
      expect(ref).toBe(oldRef); // verified with the reference that was actually paid
      return paid(b.total_amount);
    });
    const res = await h.api().get('/api/payments/verify').query({ reference: oldRef }).expect(200);
    expect(res.body.booking).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('webhook: rejects bad signatures', async () => {
    const h = await createHarness();
    await h
      .api()
      .post('/api/payments/webhook')
      .set('x-paystack-signature', 'nope')
      .send({ event: 'charge.success' })
      .expect(401);
  });

  it('webhook: asks Paystack to retry (500) on a temporary failure, then succeeds', async () => {
    const h = await createHarness();
    const b = await pendingBooking(h);
    const event = { event: 'charge.success', data: { reference: `${b.reference}-333333` } };
    h.payments.onVerify(async () => {
      throw new Error('network down');
    });
    await h.api().post('/api/payments/webhook').set('x-paystack-signature', 'valid-signature').send(event).expect(500);
    expect((await h.ctx.bookings.getById(b.id))?.payment_status).toBe('unpaid');

    h.payments.onVerify(async () => paid(b.total_amount));
    await h.api().post('/api/payments/webhook').set('x-paystack-signature', 'valid-signature').send(event).expect(200);
    expect((await h.ctx.bookings.getById(b.id))?.payment_status).toBe('paid');
  });

  it('webhook: does not retry a payment that can never apply', async () => {
    const h = await createHarness();
    const b = await pendingBooking(h);
    h.payments.onVerify(async () => paid(1));
    await h
      .api()
      .post('/api/payments/webhook')
      .set('x-paystack-signature', 'valid-signature')
      .send({ event: 'charge.success', data: { reference: `${b.reference}-444444` } })
      .expect(200);
    expect((await h.ctx.bookings.getById(b.id))?.payment_status).toBe('unpaid');
  });

  it('retry: gives a new payment link for an unpaid booking', async () => {
    const h = await createHarness();
    const b = await pendingBooking(h);
    await h.api().post(`/api/bookings/${b.reference}/pay`).send({ email: 'wrong@example.com' }).expect(404);
    const res = await h.api().post(`/api/bookings/${b.reference}/pay`).send({ email: b.guest_email }).expect(200);
    expect(res.body.paymentUrl).toMatch(/checkout\.test/);
  });
});

describe('admin API', () => {
  it('requires login, and JSON for writes', async () => {
    const h = await createHarness();
    await h.api().get('/api/admin/stats').expect(401);
    await h.api().post('/api/admin/login').send({ email: 'admin@test.local', password: 'wrong' }).expect(401);
    const agent = await h.admin();
    await agent.get('/api/admin/stats').expect(200);
    await agent.patch('/api/admin/messages/1').type('form').send('isRead=true').expect(415);
  });

  it('ignores X-Forwarded-For by default, so it cannot dodge the login limit', async () => {
    const h = await createHarness();
    let status = 0;
    for (let i = 0; i < 11; i++) {
      status = (
        await h
          .api()
          .post('/api/admin/login')
          .set('X-Forwarded-For', `10.0.0.${i}`)
          .send({ email: 'x@y.z', password: 'wrong' })
      ).status;
    }
    expect(status).toBe(429);
  });

  it('dashboard "occupied tonight" matches the forecast', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 4 });
    await h.ctx.bookings.create(
      { ...h.guest(rt, { checkIn: h.day(0), checkOut: h.day(2), rooms: 2 }), paymentMethod: 'cash' },
      { source: 'walk_in' },
    );
    const { body } = await (await h.admin()).get('/api/admin/stats').expect(200);
    expect(body).toMatchObject({ totalRooms: 4, occupiedTonight: 2, occupancyPct: 50, arrivalsToday: 1 });
    expect(body.forecast[0]).toEqual({ date: h.day(0), occupied: 2, total: 4 });
    expect(body.forecast).toHaveLength(14);
  });

  it('lists and filters bookings', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 5 });
    await h.ctx.bookings.create(
      { ...h.guest(rt, { name: 'Ada Lovelace' }), paymentMethod: 'cash' },
      { source: 'walk_in' },
    );
    await h.ctx.bookings.create({ ...h.guest(rt), paymentMethod: 'pay_at_hotel' }, { source: 'walk_in' });
    const agent = await h.admin();
    const all = await agent.get('/api/admin/bookings').expect(200);
    expect(all.body.bookings).toHaveLength(2);
    const found = await agent.get('/api/admin/bookings').query({ q: 'lovelace' }).expect(200);
    expect(found.body.bookings).toEqual([
      expect.objectContaining({ guestName: 'Ada Lovelace', paymentStatus: 'paid' }),
    ]);
  });

  it('creates walk-in bookings', async () => {
    const h = await createHarness();
    const agent = await h.admin();
    const res = await agent
      .post('/api/admin/bookings')
      .send(h.guest(await h.makeRoomType(), { checkIn: h.day(-1), checkOut: h.day(1), paymentMethod: 'pos' }))
      .expect(201);
    expect(res.body.booking).toMatchObject({ source: 'walk_in', status: 'confirmed', paymentStatus: 'paid' });
  });

  it('cannot set a booking back to "Awaiting payment"', async () => {
    const h = await createHarness();
    const b = await h.ctx.bookings.create(
      { ...h.guest(await h.makeRoomType()), paymentMethod: 'pay_at_hotel' },
      { source: 'online' },
    );
    const agent = await h.admin();
    await agent.patch(`/api/admin/bookings/${b.id}`).send({ status: 'pending_payment' }).expect(400);
  });

  it('cannot re-activate a booking whose room was re-let', async () => {
    const h = await createHarness();
    const rt = await h.makeRoomType({ total: 1 });
    const lapsed = await h.ctx.bookings.create(h.guest(rt), { source: 'online' });
    await h.expireHold(lapsed.id);
    await h.ctx.bookings.create({ ...h.guest(rt), paymentMethod: 'pay_at_hotel' }, { source: 'online' });
    const agent = await h.admin();
    await agent.patch(`/api/admin/bookings/${lapsed.id}`).send({ status: 'confirmed' }).expect(409);
  });

  it('records a payment at the desk', async () => {
    const h = await createHarness();
    const b = await h.ctx.bookings.create(
      { ...h.guest(await h.makeRoomType()), paymentMethod: 'pay_at_hotel' },
      { source: 'online' },
    );
    const agent = await h.admin();
    const res = await agent
      .patch(`/api/admin/bookings/${b.id}`)
      .send({ paymentStatus: 'paid', paymentMethod: 'pos' })
      .expect(200);
    expect(res.body.booking).toMatchObject({ status: 'confirmed', paymentStatus: 'paid', paymentMethod: 'pos' });
    expect(res.body.booking.paidAt).toEqual(expect.any(String));
  });

  it('manages room types and rates', async () => {
    const h = await createHarness();
    const agent = await h.admin();
    const created = await agent
      .post('/api/admin/room-types')
      .send({ name: 'Loft', pricePerNight: 50_000, capacity: 2, amenities: ['Balcony', ''] })
      .expect(201);
    const id = created.body.roomType.id as number;
    // No room numbers yet, so nothing to sell.
    expect(created.body.roomType).toMatchObject({ name: 'Loft', amenities: ['Balcony'], active: true, totalRooms: 0 });

    await agent
      .put(`/api/admin/room-types/${id}`)
      .send({ name: 'Loft Suite', pricePerNight: 55_000, capacity: 3 })
      .expect(200);
    const { body } = await agent.get('/api/admin/room-types').expect(200);
    expect(body.roomTypes).toEqual([
      expect.objectContaining({ name: 'Loft Suite', pricePerNight: 55_000, roomCount: 0 }),
    ]);

    await agent
      .post('/api/admin/room-types')
      .send({ name: 'Bad', pricePerNight: 1, capacity: 1, imageUrl: '//evil.example' })
      .expect(400);
  });

  it('lists messages and marks them read', async () => {
    const h = await createHarness();
    await h
      .api()
      .post('/api/contact')
      .send({ name: 'Ada', email: 'ada@example.com', message: 'Hello there' })
      .expect(201);
    const agent = await h.admin();
    const { body } = await agent.get('/api/admin/messages').expect(200);
    expect(body.messages).toEqual([expect.objectContaining({ name: 'Ada', isRead: false })]);
    await agent.patch(`/api/admin/messages/${body.messages[0].id}`).send({ isRead: true }).expect(200);
    await agent.patch('/api/admin/messages/999').send({ isRead: true }).expect(404);
  });
});
