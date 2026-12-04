import type { AdminBooking, Room } from '@grandhaven/shared';

export type NextAction =
  | { kind: 'check-in'; label: 'Check in' }
  | { kind: 'check-out'; label: 'Check out' }
  | { kind: 'confirm'; label: 'Confirm' | 'Restore' };

/** The next front-desk step for a booking, if any. `today` is the hotel's date. */
export function nextAction(b: Pick<AdminBooking, 'status' | 'checkIn' | 'checkOut'>, today: string): NextAction | null {
  switch (b.status) {
    case 'confirmed':
      // From the arrival day until the stay ends.
      return b.checkIn <= today && b.checkOut > today ? { kind: 'check-in', label: 'Check in' } : null;
    case 'checked_in':
      return { kind: 'check-out', label: 'Check out' };
    case 'pending_payment':
      return { kind: 'confirm', label: 'Confirm' };
    case 'expired':
    case 'cancelled':
      return { kind: 'confirm', label: 'Restore' };
    default:
      return null;
  }
}

export const canMarkPaid = (b: Pick<AdminBooking, 'paymentStatus' | 'status'>) =>
  b.paymentStatus !== 'paid' && b.status !== 'cancelled' && b.status !== 'expired';

export const canCancel = (b: Pick<AdminBooking, 'status'>) =>
  b.status === 'pending_payment' || b.status === 'confirmed';

/** Rooms that can be given to a guest: active, clean or inspected, and empty. */
export const isReadyForGuest = (r: Room) =>
  r.active && !r.occupant && (r.housekeeping === 'clean' || r.housekeeping === 'inspected');

/** WhatsApp link for a guest phone number; local Nigerian numbers (0803...) get the 234 country code. */
export function guestWhatsApp(phone: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '234')}`;
}
