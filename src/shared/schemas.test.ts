import { describe, expect, it } from 'vitest';
import { addDays, isIsoDate, nightsBetween, todayIn } from './dates';
import { bookingRequestSchema, contactSchema, firstIssue, roomTypeSchema } from './schemas';

const valid = {
  roomTypeId: '1',
  checkIn: '2030-01-10',
  checkOut: '2030-01-12',
  rooms: '1',
  guests: '2',
  name: '  Ada Lovelace ',
  email: ' ADA@Example.com ',
  phone: '+234 803 000 0000',
  paymentMethod: 'paystack',
};

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2030-02-28')).toBe(true);
    expect(isIsoDate('2030-02-30')).toBe(false);
    expect(isIsoDate('10/01/2030')).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
  });
  it('does date arithmetic across months and years', () => {
    expect(addDays('2029-12-31', 1)).toBe('2030-01-01');
    expect(nightsBetween('2030-02-27', '2030-03-01')).toBe(2);
    expect(todayIn('Africa/Lagos', new Date('2030-01-01T23:30:00Z'))).toBe('2030-01-02');
  });
});

describe('bookingRequestSchema', () => {
  it('coerces numbers and normalises text', () => {
    expect(bookingRequestSchema.parse(valid)).toMatchObject({
      roomTypeId: 1,
      rooms: 1,
      guests: 2,
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      specialRequests: '',
    });
  });

  it.each([
    [{ checkOut: '2030-01-10' }, 'Check-out must be at least one day after check-in.'],
    [{ checkOut: '2030-04-10' }, 'Stays longer than 60 nights: please contact us directly.'],
    [{ email: 'nope' }, 'Please enter a valid email address.'],
    [{ phone: '12' }, 'Please enter a valid phone / WhatsApp number.'],
    [{ name: '   ' }, 'Please enter your full name.'],
    [{ rooms: '11' }, 'Please choose between 1 and 10 rooms.'],
    [{ paymentMethod: 'bitcoin' }, 'Please choose a payment option.'],
  ])('rejects %o', (change, message) => {
    const result = bookingRequestSchema.safeParse({ ...valid, ...change });
    expect(result.success).toBe(false);
    if (!result.success) expect(firstIssue(result.error)).toBe(message);
  });
});

describe('other schemas', () => {
  it('requires a real message', () => {
    expect(contactSchema.safeParse({ name: 'A', email: 'a@b.co', message: 'Hi' }).success).toBe(false);
  });
  it('cleans room type input and rejects protocol-relative image URLs', () => {
    expect(
      roomTypeSchema.parse({
        name: 'Loft',
        pricePerNight: '49999.6',
        capacity: 2,
        totalRooms: 3,
        amenities: ['A', ' ', ''],
      }),
    ).toMatchObject({
      pricePerNight: 50_000,
      amenities: ['A'],
      active: true,
    });
    expect(
      roomTypeSchema.safeParse({ name: 'X', pricePerNight: 1, capacity: 1, totalRooms: 1, imageUrl: '//evil.example' })
        .success,
    ).toBe(false);
  });
});
