// Database rows -> API response shapes.
import type {
  AdminBooking,
  AssignedRoom,
  ContactMessage,
  PublicBooking,
  Room,
  RoomOccupant,
  RoomType,
  StaffMember,
} from '@grandhaven/shared';
import {
  toIso,
  type BookingWithRoom,
  type MessageRow,
  type RoomRow,
  type RoomTypeWithCount,
  type StaffRow,
} from './db.js';

export function parseAmenities(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((a): a is string => typeof a === 'string') : [];
  } catch {
    return [];
  }
}

export function toRoomType(r: RoomTypeWithCount): RoomType {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    pricePerNight: r.price_per_night,
    capacity: r.capacity,
    totalRooms: r.total_rooms,
    imageUrl: r.image_url,
    amenities: parseAmenities(r.amenities),
    active: r.active === 1,
  };
}

/** Fields safe to show the guest who made the booking. */
export function toPublicBooking(b: BookingWithRoom): PublicBooking {
  return {
    reference: b.reference,
    roomName: b.room_name,
    roomImage: b.room_image,
    guestName: b.guest_name,
    guestEmail: b.guest_email,
    guestPhone: b.guest_phone,
    checkIn: b.check_in,
    checkOut: b.check_out,
    nights: b.nights,
    guests: b.guests,
    rooms: b.rooms,
    totalAmount: b.total_amount,
    specialRequests: b.special_requests,
    status: b.status,
    paymentStatus: b.payment_status,
    paymentMethod: b.payment_method,
    holdExpiresAt: b.hold_expires_at ? toIso(b.hold_expires_at) : null,
    createdAt: toIso(b.created_at),
  };
}

/** "3:101,4:102" -> rooms, sorted by number. */
export function parseAssignedRooms(value: string | null): AssignedRoom[] {
  if (!value) return [];
  return value
    .split(',')
    .map((pair) => {
      const i = pair.indexOf(':');
      return { id: Number(pair.slice(0, i)), number: pair.slice(i + 1) };
    })
    .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
}

export function toAdminBooking(b: BookingWithRoom): AdminBooking {
  return {
    ...toPublicBooking(b),
    id: b.id,
    roomTypeId: b.room_type_id,
    source: b.source,
    paidAt: b.paid_at ? toIso(b.paid_at) : null,
    adminNotes: b.admin_notes,
    assignedRooms: parseAssignedRooms(b.assigned_rooms),
    checkedInAt: b.checked_in_at ? toIso(b.checked_in_at) : null,
    checkedOutAt: b.checked_out_at ? toIso(b.checked_out_at) : null,
    updatedAt: toIso(b.updated_at),
  };
}

export function toMessage(m: MessageRow): ContactMessage {
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    phone: m.phone,
    message: m.message,
    isRead: m.is_read === 1,
    createdAt: toIso(m.created_at),
  };
}

/** A room joined with its type name, who last updated it, and the guest staying in it. */
export interface RoomBoardRow extends RoomRow {
  room_type_name: string;
  updated_by_name: string | null;
  occupant_booking_id: number | null;
  occupant_reference: string | null;
  occupant_name: string | null;
  occupant_check_out: string | null;
}

export function toRoom(r: RoomBoardRow): Room {
  const occupant: RoomOccupant | null =
    r.occupant_booking_id === null
      ? null
      : {
          bookingId: r.occupant_booking_id,
          reference: r.occupant_reference ?? '',
          guestName: r.occupant_name ?? '',
          checkOut: r.occupant_check_out ?? '',
        };
  return {
    id: r.id,
    number: r.number,
    floor: r.floor,
    roomTypeId: r.room_type_id,
    roomTypeName: r.room_type_name,
    active: r.active === 1,
    housekeeping: r.housekeeping,
    housekeepingNote: r.housekeeping_note,
    housekeepingUpdatedAt: r.housekeeping_updated_at ? toIso(r.housekeeping_updated_at) : null,
    housekeepingUpdatedBy: r.updated_by_name,
    occupant,
  };
}

export function toStaffMember(s: StaffRow): StaffMember {
  return {
    id: s.id,
    name: s.name,
    email: s.email,
    role: s.role,
    active: s.active === 1,
    createdAt: toIso(s.created_at),
    lastLoginAt: s.last_login_at ? toIso(s.last_login_at) : null,
  };
}
