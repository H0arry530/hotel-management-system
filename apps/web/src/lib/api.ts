// The guest site's API calls. Staff endpoints live only in the staff app.
import { getSiteConfig, request } from '@grandhaven/shared/client';
import type {
  BookingRequestInput,
  ContactRequestInput,
  CreateBookingResponse,
  PublicBooking,
  Quote,
  RoomsResponse,
} from '@grandhaven/shared';

export { ApiError } from '@grandhaven/shared/client';

export const api = {
  config: getSiteConfig,
  rooms: (query: { checkIn?: string; checkOut?: string; guests?: number }, signal?: AbortSignal) =>
    request<RoomsResponse>('/rooms', { query, signal }),
  quote: (query: { roomTypeId: number; checkIn: string; checkOut: string; rooms: number }, signal?: AbortSignal) =>
    request<Quote>('/quote', { query, signal }),
  createBooking: (body: BookingRequestInput) => request<CreateBookingResponse>('/bookings', { method: 'POST', body }),
  getBooking: (reference: string, email: string, signal?: AbortSignal) =>
    request<{ booking: PublicBooking }>(`/bookings/${encodeURIComponent(reference)}`, { query: { email }, signal }),
  payBooking: (reference: string, email: string) =>
    request<{ paymentUrl: string }>(`/bookings/${encodeURIComponent(reference)}/pay`, {
      method: 'POST',
      body: { email },
    }),
  verifyPayment: (reference: string) =>
    request<{ booking: PublicBooking }>('/payments/verify', { query: { reference } }),
  contact: (body: ContactRequestInput) => request<{ ok: true }>('/contact', { method: 'POST', body }),
};
