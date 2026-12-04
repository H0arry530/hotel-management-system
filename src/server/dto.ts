// Database rows -> API response shapes.
import type { AdminBooking, ContactMessage, PublicBooking, RoomType } from '../shared/types.js';
import { toIso, type BookingWithRoom, type MessageRow, type RoomTypeRow } from './db.js';

export function parseAmenities(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((a): a is string => typeof a === 'string') : [];
  } catch {
    return [];
  }
}

export function toRoomType(r: RoomTypeRow): RoomType {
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

export function toAdminBooking(b: BookingWithRoom): AdminBooking {
  return {
    ...toPublicBooking(b),
    id: b.id,
    roomTypeId: b.room_type_id,
    source: b.source,
    paidAt: b.paid_at ? toIso(b.paid_at) : null,
    adminNotes: b.admin_notes,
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
