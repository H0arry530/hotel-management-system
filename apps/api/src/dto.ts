// Database rows -> API response shapes.
import type {
  Remittance,
  Sale,
  StockMovement,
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
import type { RemittanceWithNames } from './money.js';
import type { MovementWithNames, SaleWithNames } from './stock.js';

/** Amenities from the database (a JSON array), keeping only strings. */
export function parseAmenities(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((a): a is string => typeof a === 'string') : [];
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
    active: r.active,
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
    isRead: m.is_read,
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
    active: r.active,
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
    active: s.active,
    createdAt: toIso(s.created_at),
    lastLoginAt: s.last_login_at ? toIso(s.last_login_at) : null,
  };
}

export function toMovement(m: MovementWithNames): StockMovement {
  return {
    id: m.id,
    itemId: m.item_id,
    itemName: m.item_name,
    unit: m.item_unit,
    kind: m.kind,
    from: m.from_location,
    to: m.to_location,
    quantity: m.quantity,
    unitCost: m.unit_cost,
    unitPrice: m.unit_price,
    supplier: m.supplier,
    note: m.note,
    businessDate: m.business_date,
    createdBy: m.created_by_name,
    createdAt: toIso(m.created_at),
  };
}

export function toSale(s: SaleWithNames): Sale {
  return {
    id: s.id,
    department: s.department,
    businessDate: s.business_date,
    itemId: s.item_id,
    description: s.description,
    quantity: s.quantity,
    unitPrice: s.unit_price,
    total: s.total,
    recordedBy: s.recorded_by_name,
    createdAt: toIso(s.created_at),
  };
}

export function toRemittance(r: RemittanceWithNames): Remittance {
  return {
    id: r.id,
    department: r.department,
    businessDate: r.business_date,
    amount: r.amount,
    method: r.method,
    note: r.note,
    status: r.status,
    submittedById: r.submitted_by,
    submittedBy: r.submitted_by_name,
    submittedAt: toIso(r.submitted_at),
    reviewedBy: r.reviewed_by_name,
    reviewedAt: r.reviewed_at ? toIso(r.reviewed_at) : null,
    reviewNote: r.review_note,
    editedBy: r.edited_by_name,
    editedAt: r.edited_at ? toIso(r.edited_at) : null,
    originalAmount: r.original_amount,
  };
}
