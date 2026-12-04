import { describe, expect, it } from 'vitest';
import { booking } from '../../test/fixtures';
import { statusMessage } from './statusMessage';

describe('statusMessage', () => {
  const now = Date.parse('2030-01-01T10:00:00Z');

  it('counts down a payment hold', () => {
    const m = statusMessage({ ...booking, status: 'pending_payment', holdExpiresAt: '2030-01-01T10:25:00Z' }, { now });
    expect(m).toMatchObject({ tone: 'pending', title: 'Complete your payment' });
    expect(m.detail).toMatch(/about 25 more minutes/);
  });

  it('flags a payment that arrived too late', () => {
    expect(statusMessage({ ...booking, status: 'expired', paymentStatus: 'paid' }).title).toMatch(
      /no longer available/,
    );
    expect(statusMessage({ ...booking, status: 'expired' }).title).toBe('This booking expired before payment');
  });

  it('celebrates new bookings and payments', () => {
    expect(statusMessage(booking, { justBooked: true }).title).toBe('Reservation confirmed');
    expect(statusMessage({ ...booking, paymentStatus: 'paid' }, { justPaid: true }).title).toBe(
      'Payment received, booking confirmed!',
    );
    expect(statusMessage(booking).title).toBe('Your booking is confirmed');
  });
});
