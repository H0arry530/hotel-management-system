import { describe, expect, it } from 'vitest';
import { bookingRequestSchema } from '../shared/schemas.js';
import { AppError } from './errors.js';
import { createHarness, paid } from './test/harness.js';

const input = (raw: unknown) => bookingRequestSchema.parse(raw);

describe('availability', () => {
  it('counts per night, so back-to-back bookings share a room', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 1 });
    h.ctx.bookings.create(
      input(h.guest(rt, { checkIn: h.day(1), checkOut: h.day(3), paymentMethod: 'pay_at_hotel' })),
      { source: 'online' },
    );
    h.ctx.bookings.create(
      input(h.guest(rt, { checkIn: h.day(3), checkOut: h.day(5), paymentMethod: 'pay_at_hotel' })),
      { source: 'online' },
    );
    expect(h.ctx.inventory.roomsAvailable(rt, h.day(1), h.day(5))).toBe(0);
    expect(h.ctx.inventory.roomsAvailable(rt, h.day(5), h.day(6))).toBe(1);
  });

  it('reports the busiest future night', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 5 });
    h.ctx.bookings.create(input(h.guest(rt, { checkIn: h.day(2), checkOut: h.day(4), rooms: 2 })), {
      source: 'online',
    });
    h.ctx.bookings.create(input(h.guest(rt, { checkIn: h.day(3), checkOut: h.day(6) })), { source: 'online' });
    expect(h.ctx.inventory.maxRoomsBooked(rt, h.day(0))).toEqual({ rooms: 3, night: h.day(3) });
    expect(h.ctx.inventory.maxRoomsBooked(h.makeRoomType(), h.day(0))).toEqual({ rooms: 0, night: null });
  });

  it('stops counting a payment hold once it runs out', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 1 });
    const b = h.ctx.bookings.create(input(h.guest(rt)), { source: 'online' });
    expect(b.status).toBe('pending_payment');
    expect(h.ctx.inventory.roomsAvailable(rt, h.day(1), h.day(3))).toBe(0);
    h.expireHold(b.id);
    expect(h.ctx.inventory.roomsAvailable(rt, h.day(1), h.day(3))).toBe(1);
    expect(h.ctx.inventory.expireStaleHolds()).toBe(1);
    expect(h.ctx.bookings.getById(b.id)?.status).toBe('expired');
  });
});

describe('creating bookings', () => {
  it('refuses to overbook', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 1 });
    h.ctx.bookings.create(input(h.guest(rt)), { source: 'online' });
    expect(() => h.ctx.bookings.create(input(h.guest(rt)), { source: 'online' })).toThrow(
      expect.objectContaining({ status: 409 }),
    );
  });

  it('refuses more guests than the rooms sleep', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 3, capacity: 2 });
    expect(() => h.ctx.bookings.create(input(h.guest(rt, { guests: 3 })), { source: 'online' })).toThrow(
      /sleeps up to 2/,
    );
  });

  it('refuses past dates online but allows them for walk-ins', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 2 });
    const past = { checkIn: h.day(-1), checkOut: h.day(1) };
    expect(() => h.ctx.bookings.create(input(h.guest(rt, past)), { source: 'online' })).toThrow(/past/);
    const walkIn = h.ctx.bookings.create(input(h.guest(rt, { ...past, paymentMethod: 'cash' })), { source: 'walk_in' });
    expect(walkIn).toMatchObject({ status: 'confirmed', payment_status: 'paid' });
  });

  it('holds online card bookings and emails pay-at-hotel confirmations', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 2 });
    const card = h.ctx.bookings.create(input(h.guest(rt)), { source: 'online' });
    expect(card.status).toBe('pending_payment');
    expect(card.hold_expires_at).not.toBeNull();
    const later = h.ctx.bookings.create(input(h.guest(rt, { paymentMethod: 'pay_at_hotel' })), { source: 'online' });
    expect(later.status).toBe('confirmed');
    expect(h.sent.map((m) => m.kind)).toEqual(['bookingConfirmed']);
  });

  it('rejects pay-at-hotel when the hotel has switched it off', () => {
    const h = createHarness({ ALLOW_PAY_AT_HOTEL: 'false' });
    const rt = h.makeRoomType();
    expect(() =>
      h.ctx.bookings.create(input(h.guest(rt, { paymentMethod: 'pay_at_hotel' })), { source: 'online' }),
    ).toThrow(/payment option/);
  });

  it('caps rooms per pay-at-hotel reservation', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 10, capacity: 1 });
    expect(() =>
      h.ctx.bookings.create(input(h.guest(rt, { paymentMethod: 'pay_at_hotel', rooms: 4 })), { source: 'online' }),
    ).toThrow(/more than 3 rooms/);
    expect(h.ctx.bookings.create(input(h.guest(rt, { rooms: 4 })), { source: 'online' }).rooms).toBe(4);
  });

  it('caps open unpaid reservations per guest, matching email or phone', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 10 });
    const base = { paymentMethod: 'pay_at_hotel' as const, email: 'repeat@example.com', phone: '08035550000' };
    h.ctx.bookings.create(input(h.guest(rt, base)), { source: 'online' });
    h.ctx.bookings.create(input(h.guest(rt, base)), { source: 'online' });
    expect(() => h.ctx.bookings.create(input(h.guest(rt, base)), { source: 'online' })).toThrow(
      /already have 2 unpaid/,
    );
    const samePhone = { ...base, email: 'other@example.com', phone: '+234 803 555 0000' };
    expect(() => h.ctx.bookings.create(input(h.guest(rt, samePhone)), { source: 'online' })).toThrow(
      /already have 2 unpaid/,
    );
    // The front desk is not limited
    const walkIn = h.ctx.bookings.create(input(h.guest(rt, { ...base, paymentMethod: 'cash' })), { source: 'walk_in' });
    expect(walkIn.status).toBe('confirmed');
  });
});

describe('finding a booking from a Paystack reference', () => {
  it('finds it from the latest or an older checkout, and nothing else', () => {
    const h = createHarness();
    const b = h.ctx.bookings.create(input(h.guest(h.makeRoomType())), { source: 'online' });
    h.db.prepare('UPDATE bookings SET paystack_reference = ? WHERE id = ?').run(`${b.reference}-bbbbbb`, b.id);
    expect(h.ctx.bookings.getByPaystackRef(`${b.reference}-bbbbbb`)?.id).toBe(b.id);
    expect(h.ctx.bookings.getByPaystackRef(`${b.reference}-aaaaaa`)?.id).toBe(b.id);
    expect(h.ctx.bookings.getByPaystackRef(b.reference)).toBeUndefined();
    expect(h.ctx.bookings.getByPaystackRef(`${b.reference}-aaaaaa' OR 1=1`)).toBeUndefined();
    expect(h.ctx.bookings.getByPaystackRef('HB-NOTREAL1-aaaaaa')).toBeUndefined();
  });
});

describe('applying payments', () => {
  it('rejects underpayment and the wrong currency', () => {
    const h = createHarness();
    const b = h.ctx.bookings.create(input(h.guest(h.makeRoomType())), { source: 'online' });
    expect(() => h.ctx.bookings.applyPayment(b, paid(b.total_amount - 1))).toThrow(/less than/);
    expect(() => h.ctx.bookings.applyPayment(b, paid(b.total_amount, { currency: 'USD' }))).toThrow(/currency/);
    expect(() => h.ctx.bookings.applyPayment(b, paid(b.total_amount, { status: 'failed' }))).toThrow(AppError);
    expect(h.ctx.bookings.getById(b.id)?.payment_status).toBe('unpaid');
  });

  it('confirms a held booking once, even when applied twice', () => {
    const h = createHarness();
    const b = h.ctx.bookings.create(input(h.guest(h.makeRoomType())), { source: 'online' });
    const first = h.ctx.bookings.applyPayment(b, paid(b.total_amount));
    const second = h.ctx.bookings.applyPayment(b, paid(b.total_amount));
    expect(first).toMatchObject({ status: 'confirmed', payment_status: 'paid', hold_expires_at: null });
    expect(second.payment_status).toBe('paid');
    expect(h.sent.filter((m) => m.kind === 'bookingConfirmed')).toHaveLength(1);
  });

  it('confirms a late payment when the room is still free', () => {
    const h = createHarness();
    const b = h.ctx.bookings.create(input(h.guest(h.makeRoomType({ total: 1 }))), { source: 'online' });
    h.expireHold(b.id);
    h.ctx.inventory.expireStaleHolds();
    const updated = h.ctx.bookings.applyPayment(b, paid(b.total_amount));
    expect(updated.status).toBe('confirmed');
    expect(updated.admin_notes).toMatch(/still free/);
  });

  it('does NOT confirm a late payment when the room was re-let, and alerts instead', () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 1 });
    const late = h.ctx.bookings.create(input(h.guest(rt)), { source: 'online' });
    h.expireHold(late.id); // not yet swept: still pending, but no longer holding the room
    h.ctx.bookings.create(input(h.guest(rt, { paymentMethod: 'pay_at_hotel' })), { source: 'online' });
    h.sent.length = 0;

    const updated = h.ctx.bookings.applyPayment(late, paid(late.total_amount));
    expect(updated).toMatchObject({ payment_status: 'paid', status: 'expired' });
    expect(updated.admin_notes).toMatch(/PAID BUT NOT CONFIRMED/);
    expect(h.sent.map((m) => m.kind)).toEqual(['paymentNeedsAttention']);
    expect(h.ctx.inventory.roomsAvailable(rt, h.day(1), h.day(3))).toBe(0);
  });
});

describe('retrying payment', () => {
  it('renews the hold while the room is free', async () => {
    const h = createHarness();
    const b = h.ctx.bookings.create(input(h.guest(h.makeRoomType({ total: 1 }))), { source: 'online' });
    h.expireHold(b.id);
    const url = await h.ctx.bookings.retryPayment(b);
    expect(url).toMatch(/^https:\/\/checkout\.test\/HB-/);
    expect(h.ctx.inventory.holdsInventory(h.ctx.bookings.getById(b.id)!)).toBe(true);
  });

  it('expires the booking when the room was taken meanwhile', async () => {
    const h = createHarness();
    const rt = h.makeRoomType({ total: 1 });
    const b = h.ctx.bookings.create(input(h.guest(rt)), { source: 'online' });
    h.expireHold(b.id);
    h.ctx.bookings.create(input(h.guest(rt, { paymentMethod: 'pay_at_hotel' })), { source: 'online' });
    await expect(h.ctx.bookings.retryPayment(b)).rejects.toThrow(/taken while payment was pending/);
    expect(h.ctx.bookings.getById(b.id)?.status).toBe('expired');
  });
});
