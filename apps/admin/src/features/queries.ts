// React Query hooks for the staff API. Every key lives under ['admin'], so one invalidation
// refreshes everything after any change (a check-out changes bookings, rooms and figures at once).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { can, type Permission } from '@grandhaven/shared';
import type {
  AdminBookingsQuery,
  BookingRequestInput,
  BookingUpdate,
  HousekeepingUpdateInput,
  LoginRequest,
  RoomRequestInput,
  RoomTypeRequestInput,
  StaffCreateRequestInput,
  StaffUpdateRequest,
} from '@grandhaven/shared';
import { api } from '../lib/api';

export const adminKeys = {
  all: ['admin'] as const,
  me: ['admin', 'me'] as const,
  stats: ['admin', 'stats'] as const,
  bookings: (query: AdminBookingsQuery) => ['admin', 'bookings', query] as const,
  availability: (checkIn: string, checkOut: string) => ['admin', 'availability', checkIn, checkOut] as const,
  roomTypes: ['admin', 'room-types'] as const,
  rooms: ['admin', 'rooms'] as const,
  staff: ['admin', 'staff'] as const,
  messages: ['admin', 'messages'] as const,
};

export function useSession() {
  return useQuery({ queryKey: adminKeys.me, queryFn: api.me, staleTime: 0 });
}

/** The logged-in staff member (the shell only renders pages once there is one). */
export function useStaff() {
  return useSession().data?.staff ?? null;
}

/** Whether the logged-in staff member's role allows this. */
export function useCan(permission: Permission) {
  return can(useStaff()?.role, permission);
}

export function useStats(enabled = true) {
  return useQuery({ queryKey: adminKeys.stats, queryFn: api.stats, enabled });
}

export function useBookings(query: AdminBookingsQuery) {
  return useQuery({ queryKey: adminKeys.bookings(query), queryFn: () => api.bookings(query) });
}

export function useAvailability(checkIn: string, checkOut: string, enabled: boolean) {
  return useQuery({
    queryKey: adminKeys.availability(checkIn, checkOut),
    queryFn: () => api.availability({ checkIn, checkOut }),
    enabled,
  });
}

export function useRoomTypes() {
  return useQuery({ queryKey: adminKeys.roomTypes, queryFn: api.roomTypes });
}

export function useRooms(enabled = true) {
  return useQuery({ queryKey: adminKeys.rooms, queryFn: api.rooms, enabled });
}

export function useStaffList() {
  return useQuery({ queryKey: adminKeys.staff, queryFn: api.staff });
}

export function useMessages(enabled = true) {
  return useQuery({ queryKey: adminKeys.messages, queryFn: api.messages, enabled });
}

/** A mutation that refreshes all staff data when it succeeds. */
function useAdminMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export const useLogin = () => useAdminMutation((body: LoginRequest) => api.login(body));
export const useLogout = () => useAdminMutation(() => api.logout());
export const useUpdateBooking = () =>
  useAdminMutation(({ id, patch }: { id: number; patch: BookingUpdate }) => api.updateBooking(id, patch));
export const useCheckIn = () =>
  useAdminMutation(({ id, roomIds }: { id: number; roomIds: number[] }) => api.checkIn(id, roomIds));
export const useCheckOut = () => useAdminMutation((id: number) => api.checkOut(id));
export const useCreateBooking = () =>
  useAdminMutation((body: BookingRequestInput & { markPaid?: boolean }) => api.createBooking(body));
export const useSaveRoomType = () =>
  useAdminMutation(({ id, body }: { id: number | null; body: RoomTypeRequestInput }) =>
    id === null ? api.createRoomType(body) : api.updateRoomType(id, body),
  );
export const useSaveRoom = () =>
  useAdminMutation(({ id, body }: { id: number | null; body: RoomRequestInput }) =>
    id === null ? api.createRoom(body) : api.updateRoom(id, body),
  );
export const useSetHousekeeping = () =>
  useAdminMutation(({ id, body }: { id: number; body: HousekeepingUpdateInput }) => api.setHousekeeping(id, body));
export const useCreateStaff = () => useAdminMutation((body: StaffCreateRequestInput) => api.createStaff(body));
export const useUpdateStaff = () =>
  useAdminMutation(({ id, body }: { id: number; body: StaffUpdateRequest }) => api.updateStaff(id, body));
export const useMarkMessage = () =>
  useAdminMutation(({ id, isRead }: { id: number; isRead: boolean }) => api.markMessage(id, isRead));
export const useResetDemo = () => useAdminMutation(() => api.resetDemo());
