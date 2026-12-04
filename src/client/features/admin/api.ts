// React Query hooks for the admin API. Every key lives under ['admin'], so one
// invalidation refreshes the whole dashboard after any change.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminBookingsQuery,
  BookingRequestInput,
  BookingUpdate,
  LoginRequest,
  RoomTypeRequestInput,
} from '../../../shared/schemas';
import { api } from '../../lib/api';

export const adminKeys = {
  all: ['admin'] as const,
  me: ['admin', 'me'] as const,
  stats: ['admin', 'stats'] as const,
  bookings: (query: AdminBookingsQuery) => ['admin', 'bookings', query] as const,
  availability: (checkIn: string, checkOut: string) => ['admin', 'availability', checkIn, checkOut] as const,
  roomTypes: ['admin', 'room-types'] as const,
  messages: ['admin', 'messages'] as const,
};

export function useSession() {
  return useQuery({ queryKey: adminKeys.me, queryFn: api.admin.me, staleTime: 0 });
}

export function useStats() {
  return useQuery({ queryKey: adminKeys.stats, queryFn: api.admin.stats });
}

export function useBookings(query: AdminBookingsQuery) {
  return useQuery({ queryKey: adminKeys.bookings(query), queryFn: () => api.admin.bookings(query) });
}

export function useAvailability(checkIn: string, checkOut: string, enabled: boolean) {
  return useQuery({
    queryKey: adminKeys.availability(checkIn, checkOut),
    queryFn: () => api.admin.availability({ checkIn, checkOut }),
    enabled,
  });
}

export function useRoomTypes() {
  return useQuery({ queryKey: adminKeys.roomTypes, queryFn: api.admin.roomTypes });
}

export function useMessages() {
  return useQuery({ queryKey: adminKeys.messages, queryFn: api.admin.messages });
}

/** A mutation that refreshes all admin data when it succeeds. */
function useAdminMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}

export const useLogin = () => useAdminMutation((body: LoginRequest) => api.admin.login(body));
export const useLogout = () => useAdminMutation(() => api.admin.logout());
export const useUpdateBooking = () =>
  useAdminMutation(({ id, patch }: { id: number; patch: BookingUpdate }) => api.admin.updateBooking(id, patch));
export const useCreateBooking = () =>
  useAdminMutation((body: BookingRequestInput & { markPaid?: boolean }) => api.admin.createBooking(body));
export const useSaveRoomType = () =>
  useAdminMutation(({ id, body }: { id: number | null; body: RoomTypeRequestInput }) =>
    id === null ? api.admin.createRoomType(body) : api.admin.updateRoomType(id, body),
  );
export const useMarkMessage = () =>
  useAdminMutation(({ id, isRead }: { id: number; isRead: boolean }) => api.admin.markMessage(id, isRead));
