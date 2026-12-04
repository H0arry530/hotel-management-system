import { describe, expect, it } from 'vitest';
import { parseStaySearch } from './useStaySearch';

const today = '2030-01-10';
const parse = (qs: string) => parseStaySearch(new URLSearchParams(qs), today);

describe('parseStaySearch', () => {
  it('defaults to tonight for two guests', () => {
    expect(parse('')).toEqual({ checkIn: '2030-01-10', checkOut: '2030-01-11', guests: 2 });
  });
  it('reads a valid search', () => {
    expect(parse('checkIn=2030-02-01&checkOut=2030-02-04&guests=3')).toEqual({
      checkIn: '2030-02-01',
      checkOut: '2030-02-04',
      guests: 3,
    });
  });
  it('repairs past, reversed or nonsense values', () => {
    expect(parse('checkIn=2029-01-01&checkOut=2029-01-02&guests=0')).toEqual({
      checkIn: today,
      checkOut: '2030-01-11',
      guests: 2,
    });
    expect(parse('checkIn=2030-02-05&checkOut=2030-02-01&guests=abc')).toEqual({
      checkIn: '2030-02-05',
      checkOut: '2030-02-06',
      guests: 2,
    });
  });
});
