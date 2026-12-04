// The staff API (/api/admin). Each call is allowed or refused by the server according to the
// logged-in staff member's role.
import { getSiteConfig, request } from '@grandhaven/shared/client';
import type {
  AdminBooking,
  AdminBookingsQuery,
  AdminRoomType,
  BookingRequestInput,
  BookingUpdate,
  ContactMessage,
  DashboardStats,
  HousekeepingUpdateInput,
  LoginRequest,
  Room,
  RoomAvailability,
  RoomRequestInput,
  RoomType,
  RoomTypeRequestInput,
  SessionResponse,
  StaffCreateRequestInput,
  StaffMember,
  StaffUpdateRequest,
} from '@grandhaven/shared';

export { ApiError } from '@grandhaven/shared/client';

type BookingResponse = { booking: AdminBooking };

export const api = {
  config: getSiteConfig,

  // session
  me: () => request<SessionResponse>('/admin/me'),
  login: (body: LoginRequest) => request<SessionResponse>('/admin/login', { method: 'POST', body }),
  logout: () => request<{ ok: true }>('/admin/logout', { method: 'POST', body: {} }),

  // front desk
  stats: () => request<DashboardStats>('/admin/stats'),
  bookings: (query: AdminBookingsQuery) => request<{ bookings: AdminBooking[] }>('/admin/bookings', { query }),
  createBooking: (body: BookingRequestInput & { markPaid?: boolean }) =>
    request<BookingResponse>('/admin/bookings', { method: 'POST', body }),
  updateBooking: (id: number, body: BookingUpdate) =>
    request<BookingResponse>(`/admin/bookings/${id}`, { method: 'PATCH', body }),
  checkIn: (id: number, roomIds: number[]) =>
    request<BookingResponse>(`/admin/bookings/${id}/check-in`, { method: 'POST', body: { roomIds } }),
  checkOut: (id: number) => request<BookingResponse>(`/admin/bookings/${id}/check-out`, { method: 'POST', body: {} }),
  availability: (query: { checkIn: string; checkOut: string }) =>
    request<{ roomTypes: RoomAvailability[] }>('/admin/availability', { query }),

  // rooms
  roomTypes: () => request<{ roomTypes: AdminRoomType[] }>('/admin/room-types'),
  createRoomType: (body: RoomTypeRequestInput) =>
    request<{ roomType: RoomType }>('/admin/room-types', { method: 'POST', body }),
  updateRoomType: (id: number, body: RoomTypeRequestInput) =>
    request<{ roomType: RoomType }>(`/admin/room-types/${id}`, { method: 'PUT', body }),
  rooms: () => request<{ rooms: Room[] }>('/admin/rooms'),
  createRoom: (body: RoomRequestInput) => request<{ room: Room }>('/admin/rooms', { method: 'POST', body }),
  updateRoom: (id: number, body: RoomRequestInput) =>
    request<{ room: Room }>(`/admin/rooms/${id}`, { method: 'PUT', body }),
  setHousekeeping: (id: number, body: HousekeepingUpdateInput) =>
    request<{ room: Room }>(`/admin/rooms/${id}/housekeeping`, { method: 'PATCH', body }),

  // staff
  staff: () => request<{ staff: StaffMember[] }>('/admin/staff'),
  createStaff: (body: StaffCreateRequestInput) =>
    request<{ staff: StaffMember }>('/admin/staff', { method: 'POST', body }),
  updateStaff: (id: number, body: StaffUpdateRequest) =>
    request<{ staff: StaffMember }>(`/admin/staff/${id}`, { method: 'PATCH', body }),

  // messages
  messages: () => request<{ messages: ContactMessage[] }>('/admin/messages'),
  markMessage: (id: number, isRead: boolean) =>
    request<{ ok: true }>(`/admin/messages/${id}`, { method: 'PATCH', body: { isRead } }),

  // demo
  resetDemo: () => request<{ ok: true }>('/admin/demo/reset', { method: 'POST', body: {} }),
};
