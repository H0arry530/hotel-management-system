import crypto from 'node:crypto';
import { AppError } from './errors.js';

export interface VerifiedPayment {
  status: string; // "success" when paid
  amount: number; // major currency units (naira)
  currency: string;
  paidAt: string | null;
}

export interface PaymentGateway {
  /** Starts a payment and returns the page to send the guest to. */
  initialize(args: {
    email: string;
    amount: number;
    reference: string;
    callbackUrl: string;
    metadata: Record<string, unknown>;
  }): Promise<{ authorizationUrl: string }>;
  /** Asks the payment provider what actually happened to a payment. */
  verify(reference: string, expected: { amount: number; currency: string }): Promise<VerifiedPayment>;
  /** Checks a webhook really came from the provider. */
  isValidWebhook(rawBody: Buffer | undefined, signature: string | undefined): boolean;
}

interface PaystackResponse<T> {
  status?: boolean;
  message?: string;
  data?: T;
}

/** Paystack: https://paystack.com/docs/api */
export function createPaystackGateway(
  secretKey: string,
  currency: string,
  fetchImpl: typeof fetch = fetch,
): PaymentGateway {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const res = await fetchImpl(`https://api.paystack.co${path}`, {
      method,
      headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as PaystackResponse<T>;
    if (!res.ok || json.status === false || json.data === undefined) {
      throw new AppError(json.message || `Paystack request failed (${res.status})`, 502);
    }
    return json.data;
  }

  return {
    async initialize({ email, amount, reference, callbackUrl, metadata }) {
      const data = await call<{ authorization_url: string }>('POST', '/transaction/initialize', {
        email,
        amount: Math.round(amount * 100), // Paystack wants the lowest unit (kobo)
        currency,
        reference,
        callback_url: callbackUrl,
        metadata,
      });
      return { authorizationUrl: data.authorization_url };
    },

    async verify(reference) {
      const data = await call<{ status: string; amount: number; currency: string; paid_at?: string | null }>(
        'GET',
        `/transaction/verify/${encodeURIComponent(reference)}`,
      );
      return { status: data.status, amount: data.amount / 100, currency: data.currency, paidAt: data.paid_at ?? null };
    },

    isValidWebhook(rawBody, signature) {
      if (!rawBody || !signature) return false;
      const expected = Buffer.from(crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex'));
      const given = Buffer.from(signature);
      return expected.length === given.length && crypto.timingSafeEqual(expected, given);
    },
  };
}

/**
 * Fake payments for development and demo mode: the "checkout" is a page on this site with a
 * "Simulate successful payment" button, and every payment verifies as paid in full.
 */
export function createSimulatedGateway(): PaymentGateway {
  return {
    async initialize({ reference }) {
      // Relative, so it works on any host (including Vercel preview URLs).
      return { authorizationUrl: `/booking?reference=${encodeURIComponent(reference)}&simulated=1` };
    },
    async verify(_reference, expected) {
      return {
        status: 'success',
        amount: expected.amount,
        currency: expected.currency,
        paidAt: new Date().toISOString(),
      };
    },
    isValidWebhook: () => false,
  };
}
