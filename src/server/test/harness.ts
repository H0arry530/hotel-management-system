// Test harness: a fresh in-memory app per call, with a fake mailer and payment gateway.
import request from 'supertest';
import type { BookingRequest } from '../../shared/schemas.js';
import { addDays, todayIn } from '../../shared/dates.js';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { createContext } from '../context.js';
import { openDatabase, toSqlTime } from '../db.js';
import type { Mailer } from '../mailer.js';
import type { PaymentGateway, VerifiedPayment } from '../payments.js';

export const TEST_ENV = {
  NODE_ENV: 'test',
  DB_PATH: ':memory:',
  HOTEL_TIMEZONE: 'Africa/Lagos',
  CURRENCY: 'NGN',
  ADMIN_EMAIL: 'admin@test.local',
  ADMIN_PASSWORD: 'test-password',
  SESSION_SECRET: 'test-secret-test-secret-test-secret',
  PAYSTACK_SECRET_KEY: 'sk_test_dummy',
};

export interface SentMail {
  kind: keyof Mailer;
  to: string;
}

export function fakeMailer() {
  const sent: SentMail[] = [];
  const mailer: Mailer = {
    bookingConfirmed: async (b) => void sent.push({ kind: 'bookingConfirmed', to: b.guest_email }),
    paymentNeedsAttention: async (b) => void sent.push({ kind: 'paymentNeedsAttention', to: b.guest_email }),
    contactReceived: async (m) => void sent.push({ kind: 'contactReceived', to: m.email }),
  };
  return { mailer, sent };
}

/** A payment gateway whose verify() result each test can set. */
export function fakeGateway() {
  let verifyResult: (ref: string) => Promise<VerifiedPayment> = async () => {
    throw new Error('verify() not set up in this test');
  };
  const gateway: PaymentGateway = {
    initialize: async ({ reference }) => ({ authorizationUrl: `https://checkout.test/${reference}` }),
    verify: (ref) => verifyResult(ref),
    isValidWebhook: (raw, sig) => Boolean(raw) && sig === 'valid-signature',
  };
  return {
    gateway,
    onVerify(fn: (ref: string) => Promise<VerifiedPayment>) {
      verifyResult = fn;
    },
  };
}

export const paid = (amount: number, extra: Partial<VerifiedPayment> = {}): VerifiedPayment => ({
  status: 'success',
  amount,
  currency: 'NGN',
  paidAt: new Date().toISOString(),
  ...extra,
});

export function createHarness(env: Record<string, string> = {}) {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const { mailer, sent } = fakeMailer();
  const payments = fakeGateway();
  const db = openDatabase(':memory:');
  const ctx = createContext(config, { db, mailer, payments: payments.gateway });
  const app = createApp(ctx);

  const today = () => todayIn(config.hotel.timezone);
  const day = (n: number) => addDays(today(), n);

  let rooms = 0;
  function makeRoomType({ total = 1, capacity = 2, price = 10_000, active = true } = {}): number {
    rooms += 1;
    return Number(
      db
        .prepare('INSERT INTO room_types (name, price_per_night, capacity, total_rooms, active) VALUES (?, ?, ?, ?, ?)')
        .run(`Test Room ${rooms}`, price, capacity, total, active ? 1 : 0).lastInsertRowid,
    );
  }

  let guests = 0;
  /** Booking input for a new, unique guest. */
  function guest(roomTypeId: number, extra: Partial<BookingRequest> = {}): BookingRequest {
    guests += 1;
    return {
      roomTypeId,
      checkIn: day(1),
      checkOut: day(3),
      rooms: 1,
      guests: 1,
      name: `Guest ${guests}`,
      email: `guest${guests}@example.com`,
      phone: `0803000${String(guests).padStart(4, '0')}`,
      paymentMethod: 'paystack',
      specialRequests: '',
      ...extra,
    };
  }

  /** Pretends a booking's payment hold ran out a minute ago (without the sweeper running). */
  function expireHold(id: number) {
    db.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id = ?').run(
      toSqlTime(new Date(Date.now() - 60_000)),
      id,
    );
  }

  /** A supertest agent logged in as the admin. */
  async function admin() {
    const agent = request.agent(app);
    await agent
      .post('/api/admin/login')
      .send({ email: TEST_ENV.ADMIN_EMAIL, password: TEST_ENV.ADMIN_PASSWORD })
      .expect(200);
    return agent;
  }

  return {
    config,
    ctx,
    app,
    db,
    sent,
    payments,
    today,
    day,
    makeRoomType,
    guest,
    expireHold,
    admin,
    api: () => request(app),
  };
}
