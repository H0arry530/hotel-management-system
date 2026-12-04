import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { StaySearch } from './useStaySearch';

export const roomsQueryKey = (s: StaySearch) => ['rooms', s.checkIn, s.checkOut, s.guests] as const;

export function useRooms(search: StaySearch) {
  return useQuery({
    queryKey: roomsQueryKey(search),
    queryFn: ({ signal }) => api.rooms(search, signal),
    placeholderData: keepPreviousData,
  });
}

export interface QuoteInput {
  roomTypeId: number;
  checkIn: string;
  checkOut: string;
  rooms: number;
}

/** Live price and availability; only asks when the input is complete. */
export function useQuote(input: QuoteInput | null) {
  return useQuery({
    queryKey: ['quote', input],
    queryFn: ({ signal }) => api.quote(input!, signal),
    enabled: input !== null,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}
