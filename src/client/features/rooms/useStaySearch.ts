import { useSearchParams } from 'react-router';
import { MAX_GUESTS_PER_BOOKING } from '../../../shared/constants';
import { addDays, isIsoDate, todayLocal } from '../../../shared/dates';

export interface StaySearch {
  checkIn: string;
  checkOut: string;
  guests: number;
}

/** Reads a stay search from URL params, falling back to tonight for 2 guests when missing or invalid. */
export function parseStaySearch(params: URLSearchParams, today = todayLocal()): StaySearch {
  const rawIn = params.get('checkIn');
  const checkIn = isIsoDate(rawIn) && rawIn >= today ? rawIn : today;
  const rawOut = params.get('checkOut');
  const checkOut = isIsoDate(rawOut) && rawOut > checkIn ? rawOut : addDays(checkIn, 1);
  const guests = Number(params.get('guests'));
  return {
    checkIn,
    checkOut,
    guests: Number.isInteger(guests) && guests >= 1 && guests <= MAX_GUESTS_PER_BOOKING ? guests : 2,
  };
}

/** The current stay search, kept in the URL so it can be shared and survives reloads. */
export function useStaySearch() {
  const [params, setParams] = useSearchParams();
  const search = parseStaySearch(params);
  function setSearch(next: StaySearch) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('checkIn', next.checkIn);
        p.set('checkOut', next.checkOut);
        p.set('guests', String(next.guests));
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  }
  return [search, setSearch] as const;
}
