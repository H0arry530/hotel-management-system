import type { PublicBooking } from '@grandhaven/shared';
import { formatMoney, plural } from '@grandhaven/shared/client';

export type StatusTone = 'success' | 'pending' | 'problem' | 'neutral';

export interface StatusMessage {
  tone: StatusTone;
  title: string;
  detail: string;
}

/** The headline for a booking, given its state and how the guest arrived on the page. */
export function statusMessage(
  b: PublicBooking,
  { justBooked = false, justPaid = false, currency = 'NGN', now = Date.now() } = {},
): StatusMessage {
  const paid = b.paymentStatus === 'paid';
  if (b.status === 'pending_payment') {
    const mins = b.holdExpiresAt ? Math.max(0, Math.round((Date.parse(b.holdExpiresAt) - now) / 60_000)) : null;
    return {
      tone: 'pending',
      title: 'Complete your payment',
      detail: `Your room is held${mins !== null ? ` for about ${plural(mins, 'more minute')}` : ''}. Pay now to confirm it.`,
    };
  }
  if ((b.status === 'cancelled' || b.status === 'expired') && paid) {
    return {
      tone: 'problem',
      title: 'Payment received, but the room is no longer available',
      detail:
        'Your payment arrived after the room hold ended. We will contact you to offer another room or a full refund.',
    };
  }
  if (b.status === 'cancelled' || b.status === 'expired') {
    return {
      tone: 'problem',
      title: b.status === 'expired' ? 'This booking expired before payment' : 'This booking was cancelled',
      detail: 'Contact us if you think this is a mistake, or make a new booking.',
    };
  }
  if (b.status === 'checked_out') {
    return { tone: 'neutral', title: 'Thank you for staying with us', detail: 'We hope to welcome you again soon.' };
  }
  if (justPaid) {
    return {
      tone: 'success',
      title: 'Payment received, booking confirmed!',
      detail: `We've emailed the details to ${b.guestEmail}.`,
    };
  }
  if (justBooked && !paid) {
    return {
      tone: 'success',
      title: 'Reservation confirmed',
      detail: `Please pay ${formatMoney(b.totalAmount, currency)} on arrival. Details were sent to ${b.guestEmail}.`,
    };
  }
  return {
    tone: 'success',
    title: 'Your booking is confirmed',
    detail: `We've emailed the details to ${b.guestEmail}.`,
  };
}
