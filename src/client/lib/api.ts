// Typed client for the hotel API. Every call goes through `request`, which throws ApiError
// with the server's readable message on failure.
import type {
  AdminBookingsQuery,
  BookingRequestInput,
  BookingUpdate,
  ContactRequestInput,
  LoginRequest,
  RoomTypeRequestInput,
} from '../../shared/schemas';
import type {
  AdminBooking,
  AdminRoomType,
  ApiErrorBody,
  ContactMessage,
  CreateBookingResponse,
  DashboardStats,
  PublicBooking,
  Quote,
  RoomAvailability,
  RoomsResponse,
  RoomType,
  SiteConfig,
} from '../../shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: Partial<ApiErrorBody> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Query = Record<string, string | number | undefined | null>;

function withQuery(path: string, query?: Query) {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export async function request<T>(
  path: string,
  {
    method = 'GET',
    body,
    query,
    signal,
  }: { method?: string; body?: unknown; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(withQuery(`/api${path}`, query), {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Please check your connection and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const errorBody = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(errorBody.error || 'Something went wrong. Please try again.', res.status, errorBody);
  }
  return data as T;
}

export const api = {
  config: (signal?: AbortSignal) => request<SiteConfig>('/config', { signal }),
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

  admin: {
    me: () => request<{ loggedIn: boolean }>('/admin/me'),
    login: (body: LoginRequest) => request<{ ok: true }>('/admin/login', { method: 'POST', body }),
    logout: () => request<{ ok: true }>('/admin/logout', { method: 'POST', body: {} }),
    stats: () => request<DashboardStats>('/admin/stats'),
    bookings: (query: AdminBookingsQuery) => request<{ bookings: AdminBooking[] }>('/admin/bookings', { query }),
    createBooking: (body: BookingRequestInput & { markPaid?: boolean }) =>
      request<{ booking: AdminBooking }>('/admin/bookings', { method: 'POST', body }),
    updateBooking: (id: number, body: BookingUpdate) =>
      request<{ booking: AdminBooking }>(`/admin/bookings/${id}`, { method: 'PATCH', body }),
    availability: (query: { checkIn: string; checkOut: string }) =>
      request<{ roomTypes: RoomAvailability[] }>('/admin/availability', { query }),
    roomTypes: () => request<{ roomTypes: AdminRoomType[] }>('/admin/room-types'),
    createRoomType: (body: RoomTypeRequestInput) =>
      request<{ roomType: RoomType }>('/admin/room-types', { method: 'POST', body }),
    updateRoomType: (id: number, body: RoomTypeRequestInput) =>
      request<{ roomType: RoomType }>(`/admin/room-types/${id}`, { method: 'PUT', body }),
    messages: () => request<{ messages: ContactMessage[] }>('/admin/messages'),
    markMessage: (id: number, isRead: boolean) =>
      request<{ ok: true }>(`/admin/messages/${id}`, { method: 'PATCH', body: { isRead } }),
  },
};
