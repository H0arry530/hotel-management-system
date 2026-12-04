import type { BookingStatus } from '../../../shared/constants';
import type { AdminBooking } from '../../../shared/types';

export interface StatusAction {
  label: string;
  status: BookingStatus;
}

/** The next front-desk step for a booking, if any. */
export function nextStatusAction(b: Pick<AdminBooking, 'status'>): StatusAction | null {
  switch (b.status) {
    case 'confirmed':
      return { label: 'Check in', status: 'checked_in' };
    case 'checked_in':
      return { label: 'Check out', status: 'checked_out' };
    case 'pending_payment':
      return { label: 'Confirm', status: 'confirmed' };
    case 'expired':
    case 'cancelled':
      return { label: 'Restore', status: 'confirmed' };
    default:
      return null;
  }
}

export const canMarkPaid = (b: Pick<AdminBooking, 'paymentStatus' | 'status'>) =>
  b.paymentStatus !== 'paid' && b.status !== 'cancelled' && b.status !== 'expired';

export const canCancel = (b: Pick<AdminBooking, 'status'>) =>
  b.status === 'pending_payment' || b.status === 'confirmed';

/** WhatsApp link for a guest phone number; local Nigerian numbers (0803...) get the 234 country code. */
export function guestWhatsApp(phone: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '234')}`;
}
