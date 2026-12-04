import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { todayIn } from '@grandhaven/shared';
import { ConfigError, loadConfig } from './config.js';
import { createLimiter } from './ratelimit.js';
import { appFor } from './test/harness.js';

describe('loadConfig', () => {
  it('keeps the payment simulator off unless asked for', async () => {
    expect(loadConfig({}).paymentSimulator).toBe(false);
    expect(loadConfig({ PAYMENT_SIMULATOR: 'true' }).paymentSimulator).toBe(true);
    expect(loadConfig({ PAYMENT_SIMULATOR: 'true', PAYSTACK_SECRET_KEY: 'sk_test_x' }).paymentSimulator).toBe(false);
  });

  it('refuses unsafe production settings', async () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(ConfigError);
    try {
      loadConfig({ NODE_ENV: 'production', PAYMENT_SIMULATOR: 'true' });
    } catch (err) {
      expect((err as ConfigError).problems).toEqual([
        'PAYSTACK_SECRET_KEY is not set',
        'PAYMENT_SIMULATOR must be off',
        'ADMIN_PASSWORD is still the default',
        'SESSION_SECRET must be a long random string',
      ]);
    }
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        PAYSTACK_SECRET_KEY: 'sk_live_x',
        ADMIN_PASSWORD: 'a-strong-password',
        SESSION_SECRET: 'k3J9x0Qm2vLr8TzYp4WcHn6B',
      }),
    ).not.toThrow();
  });

  it('rejects an invalid time zone', async () => {
    expect(() => loadConfig({ HOTEL_TIMEZONE: 'Mars/Olympus' })).toThrow(/not a valid time zone/);
  });

  it('only trusts X-Forwarded-For when told to, or on Vercel', async () => {
    expect(loadConfig({}).trustProxy).toBe(false);
    expect(loadConfig({ TRUST_PROXY: 'true' }).trustProxy).toBe(1);
    expect(loadConfig({ TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(loadConfig({ VERCEL: '1' }).trustProxy).toBe(1);
  });

  it('uses the Vercel address when BASE_URL is not set', async () => {
    expect(loadConfig({ VERCEL: '1', VERCEL_URL: 'hotel-abc.vercel.app' }).baseUrl).toBe(
      'https://hotel-abc.vercel.app',
    );
    expect(loadConfig({ BASE_URL: 'https://book.example.com/' }).baseUrl).toBe('https://book.example.com');
  });
});

describe('demo mode on Vercel', () => {
  // Production on Vercel with nothing configured, and a live key that must be ignored.
  const config = loadConfig({ VERCEL: '1', NODE_ENV: 'production', PAYSTACK_SECRET_KEY: 'sk_live_ignored' });

  it('switches itself on: in memory, simulated payments, no email', async () => {
    expect(config).toMatchObject({ demo: true, databaseUrl: '', dataDir: undefined, paymentSimulator: true });
    expect(config.smtp.host).toBe('');
    expect(config.secureCookies).toBe(true);
    expect(config.showDemoLogins).toBe(true);
    expect(config.demoStaff.map((s) => [s.role, s.email, s.password])).toEqual([
      ['manager', 'demo@example.com', 'demo1234'],
      ['reception', 'reception@example.com', 'demo1234'],
      ['housekeeping', 'housekeeping@example.com', 'demo1234'],
      ['storekeeper', 'store@example.com', 'demo1234'],
      ['purchaser', 'purchaser@example.com', 'demo1234'],
      ['auditor', 'auditor@example.com', 'demo1234'],
      ['bar', 'bar@example.com', 'demo1234'],
      ['restaurant', 'restaurant@example.com', 'demo1234'],
    ]);
  });

  it('hides the demo logins once a private password is set, and uses it for them', async () => {
    const own = loadConfig({ VERCEL: '1', ADMIN_PASSWORD: 'own-password' });
    expect(own.showDemoLogins).toBe(false);
    expect(own.demoStaff.every((s) => s.password === 'own-password')).toBe(true);
  });

  it('loads sample data the dashboard can show, and lets a guest book and pay', async () => {
    const { app } = await appFor(config);
    const agent = request.agent(app);
    const { body: site } = await agent.get('/api/config').expect(200);
    expect(site.demo).toBe(true);
    expect(site.demoAccounts).toHaveLength(8);
    const manager = site.demoAccounts[0];
    const login = await agent
      .post('/api/admin/login')
      .send({ email: manager.email, password: manager.password })
      .expect(200);
    expect(login.body.staff).toMatchObject({ role: 'manager', email: 'demo@example.com' });
    // Production cookies are Secure (HTTPS only), so pass it along by hand over plain HTTP.
    const cookie = String(login.headers['set-cookie']).split(';')[0]!;
    expect(String(login.headers['set-cookie'])).toMatch(/; Secure/);
    const { body: stats } = await agent.get('/api/admin/stats').set('Cookie', cookie).expect(200);
    expect(stats.inHouse).toBeGreaterThanOrEqual(3);
    expect(stats.arrivalsToday).toBeGreaterThanOrEqual(2);
    expect(stats.departuresToday).toBeGreaterThanOrEqual(1);
    expect(stats.unreadMessages).toBeGreaterThanOrEqual(2);
    expect(stats.roomsToClean).toBe(2);
    expect(stats.roomsOutOfOrder).toBe(1);

    // Every guest in house has a room on the board.
    const { body: board } = await agent.get('/api/admin/rooms').set('Cookie', cookie).expect(200);
    expect(board.rooms).toHaveLength(21);
    expect(board.rooms.filter((r: { occupant: unknown }) => r.occupant)).toHaveLength(stats.inHouse);

    const checkIn = new Date(Date.now() + 20 * 86_400_000);
    const day = (d: Date) => todayIn(config.hotel.timezone, d);
    const { body } = await agent
      .post('/api/bookings')
      .send({
        roomTypeId: 1,
        checkIn: day(checkIn),
        checkOut: day(new Date(checkIn.getTime() + 2 * 86_400_000)),
        rooms: 1,
        guests: 1,
        name: 'Demo Visitor',
        email: 'visitor@example.com',
        phone: '08030000000',
        paymentMethod: 'paystack',
      })
      .expect(201);
    expect(body.paymentUrl).toMatch(/^\/booking\?reference=HB-.+&simulated=1$/);
    const psRef = new URL(body.paymentUrl, 'http://x').searchParams.get('reference');
    const verified = await agent.get('/api/payments/verify').query({ reference: psRef }).expect(200);
    expect(verified.body.booking).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });
});

describe('rate limiter', () => {
  it('blocks after the limit and resets after the window', async () => {
    const limiter = createLimiter({ windowMs: 50, max: 2 });
    expect([limiter.hit('a'), limiter.hit('a'), limiter.hit('a'), limiter.hit('b')]).toEqual([
      false,
      false,
      true,
      false,
    ]);
    await new Promise((r) => setTimeout(r, 120));
    expect(limiter.hit('a')).toBe(false);
  });
});

describe('dates', () => {
  it('uses the hotel time zone for "today", not the server clock', async () => {
    // 23:30 UTC on 1 Jan is already 00:30 on 2 Jan in Lagos (UTC+1)
    expect(todayIn('Africa/Lagos', new Date('2026-01-01T23:30:00Z'))).toBe('2026-01-02');
  });
});
