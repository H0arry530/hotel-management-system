import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse, server } from '../test/server';
import { api, ApiError } from './api';
import { formatDate, formatMoney, plural, telLink, whatsappLink } from '@grandhaven/shared/client';
import { readJson, writeJson } from './storage';

describe('format', () => {
  it('formats naira without decimals', () => {
    expect(formatMoney(45_000)).toMatch(/45,000/);
    expect(formatMoney(45_000)).toMatch(/₦|NGN/);
  });
  it('formats calendar dates without shifting the day', () => {
    expect(formatDate('2030-01-10')).toBe('Thu, 10 Jan 2030');
  });
  it('builds contact links', () => {
    expect(plural(1, 'night')).toBe('1 night');
    expect(plural(3, 'night')).toBe('3 nights');
    expect(whatsappLink('2348000000000', 'Hi there')).toBe('https://wa.me/2348000000000?text=Hi%20there');
    expect(telLink('+234 (800) 000-0000')).toBe('tel:+2348000000000');
  });
});

describe('api client', () => {
  it('throws ApiError with the server message and body', async () => {
    server.use(
      http.get('/api/bookings/:ref', () => HttpResponse.json({ error: 'No booking found.' }, { status: 404 })),
    );
    const err = await api.getBooking('HB-X', 'a@b.co').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ message: 'No booking found.', status: 404 });
  });

  it('explains network failures', async () => {
    server.use(http.get('/api/config', () => HttpResponse.error()));
    await expect(api.config()).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/connection/) });
  });

  it('sends JSON bodies and query strings', async () => {
    let seen: { url: string; body: unknown } | undefined;
    server.use(
      http.post('/api/bookings/:ref/pay', async ({ request }) => {
        seen = { url: request.url, body: await request.json() };
        return HttpResponse.json({ paymentUrl: '/x' });
      }),
    );
    await api.payBooking('HB-ABC', 'a@b.co');
    expect(seen).toEqual({ url: expect.stringMatching(/\/api\/bookings\/HB-ABC\/pay$/), body: { email: 'a@b.co' } });
  });
});

describe('storage', () => {
  afterEach(() => vi.restoreAllMocks());
  it('round-trips JSON and survives blocked storage', () => {
    writeJson('k', { a: 1 });
    expect(readJson('k', { a: 0, b: 2 })).toEqual({ a: 1, b: 2 });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readJson('k', { a: 0 })).toEqual({ a: 0 });
  });
});
