// Test harness: a fresh in-memory app per call, with a fake mailer and payment gateway.
import request from 'supertest';
import { addDays, STAFF_ROLES, todayIn, type BookingRequest, type StaffRole } from '@grandhaven/shared';
import { createApp } from '../app.js';
import { loadConfig, type Config } from '../config.js';
import { createContext, type ContextOverrides } from '../context.js';
import { ALL_TABLES, createPglite, migrate, wrapPglite, type Db } from '../db.js';
import { seedDatabase } from '../setup.js';
import type { Mailer } from '../mailer.js';
import type { PaymentGateway, VerifiedPayment } from '../payments.js';
import { seedStaff } from '../seed.js';

export const TEST_ENV = {
  NODE_ENV: 'test',
  HOTEL_TIMEZONE: 'Africa/Lagos',
  CURRENCY: 'NGN',
  ADMIN_EMAIL: 'admin@test.local',
  ADMIN_PASSWORD: 'test-password',
  SESSION_SECRET: 'test-secret-test-secret-test-secret',
  PAYSTACK_SECRET_KEY: 'sk_test_dummy',
};

// One embedded database per test file (tests in a file run one at a time). Starting Postgres
// takes seconds; emptying the tables between tests takes milliseconds.
let shared: Promise<Db> | null = null;

/** An empty database with the tables created. */
export async function freshDb(): Promise<Db> {
  shared ??= createPglite().then(async (pglite) => {
    const db = wrapPglite(pglite);
    await migrate(db);
    return { ...db, close: async () => {} }; // shared: tests must not close it
  });
  const db = await shared;
  await db.exec(
    `TRUNCATE ${ALL_TABLES.join(', ')} RESTART IDENTITY CASCADE; DELETE FROM meta WHERE key <> 'schema_version'`,
  );
  return db;
}

/** A full app (sample data and all) for `config`, on a fresh database. */
export async function appFor(config: Config, overrides: ContextOverrides = {}) {
  const ctx = await createContext(config, { db: await freshDb(), ...overrides });
  await seedDatabase(ctx);
  return { ctx, app: createApp(ctx) };
}

export const STAFF_PASSWORD = 'staff-password';
/** One account per role; the manager's comes from ADMIN_EMAIL. */
export const STAFF_EMAILS = Object.fromEntries(
  STAFF_ROLES.map((role) => [role, role === 'manager' ? TEST_ENV.ADMIN_EMAIL : `${role}@test.local`]),
) as Record<StaffRole, string>;

const roleName = (role: StaffRole) => `Test ${role[0]!.toUpperCase()}${role.slice(1)}`;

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

export async function createHarness(env: Record<string, string> = {}) {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const { mailer, sent } = fakeMailer();
  const payments = fakeGateway();
  const db = await freshDb();
  const ctx = await createContext(config, { db, mailer, payments: payments.gateway });
  await seedStaff(
    db,
    STAFF_ROLES.map((role) => ({
      name: roleName(role),
      email: STAFF_EMAILS[role],
      role,
      password: role === 'manager' ? TEST_ENV.ADMIN_PASSWORD : STAFF_PASSWORD,
    })),
  );
  const app = createApp(ctx);

  const today = () => todayIn(config.hotel.timezone);
  const day = (n: number) => addDays(today(), n);

  let types = 0;
  /** A room type with `total` rooms, numbered <type><nn> (101, 102... for the first type). */
  async function makeRoomType({ total = 1, capacity = 2, price = 10_000, active = true } = {}): Promise<number> {
    types += 1;
    const n = types;
    const row = await db.one<{ id: number }>(
      'INSERT INTO room_types (name, price_per_night, capacity, active) VALUES ($1, $2, $3, $4) RETURNING id',
      [`Test Room ${n}`, price, capacity, active],
    );
    for (let i = 1; i <= total; i++) {
      await db.run('INSERT INTO rooms (number, room_type_id, floor) VALUES ($1, $2, $3)', [
        `${n}${String(i).padStart(2, '0')}`,
        row!.id,
        n,
      ]);
    }
    return row!.id;
  }

  /** Room ids of a type, by number. */
  const roomIds = async (roomTypeId: number) =>
    (await db.query<{ id: number }>('SELECT id FROM rooms WHERE room_type_id = $1 ORDER BY number', [roomTypeId])).map(
      (r) => r.id,
    );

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
  async function expireHold(id: number) {
    await db.run('UPDATE bookings SET hold_expires_at = $1 WHERE id = $2', [new Date(Date.now() - 60_000), id]);
  }

  /** A supertest agent logged in as a staff member with this role. */
  async function staff(role: StaffRole) {
    const agent = request.agent(app);
    const password = role === 'manager' ? TEST_ENV.ADMIN_PASSWORD : STAFF_PASSWORD;
    await agent.post('/api/admin/login').send({ email: STAFF_EMAILS[role], password }).expect(200);
    return agent;
  }
  /** A supertest agent logged in as the manager. */
  const admin = () => staff('manager');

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
    roomIds,
    guest,
    expireHold,
    admin,
    staff,
    api: () => request(app),
  };
}
