import type { NavigateFunction } from 'react-router';

/**
 * Sends the guest to the payment page. Paystack checkout is another site; the simulator
 * (development and demo) is a page of this app, so it navigates in place.
 */
export function goToPayment(url: string, navigate: NavigateFunction) {
  if (url.startsWith('/')) void navigate(url);
  else window.location.assign(url);
}
