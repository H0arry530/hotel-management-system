const crypto = require('crypto');
const config = require('./config');

const API = 'https://api.paystack.co';

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${config.paystack.secretKey}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.status === false) {
    const err = new Error(json.message || `Paystack request failed (${res.status})`);
    err.status = 502;
    throw err;
  }
  return json.data;
}

/** Start a transaction. Returns { authorization_url, reference }. */
async function initialize({ email, amount, reference, callbackUrl, metadata }) {
  if (config.paymentSimulator) {
    return {
      authorization_url: `${config.baseUrl}/booking.html?reference=${encodeURIComponent(reference)}&simulated=1`,
      reference,
    };
  }
  return call('POST', '/transaction/initialize', {
    email,
    amount: Math.round(amount * 100), // Paystack wants the lowest unit (kobo)
    currency: config.hotel.currency,
    reference,
    callback_url: callbackUrl,
    metadata,
  });
}

/** Verify a transaction. Returns { status, amount (major units), currency, paid_at, channel }. */
async function verify(reference, { simulatedAmount } = {}) {
  if (config.paymentSimulator) {
    return {
      status: 'success',
      amount: simulatedAmount,
      currency: config.hotel.currency,
      paid_at: new Date().toISOString(),
      channel: 'simulator',
    };
  }
  const data = await call('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
  return { ...data, amount: data.amount / 100 };
}

function isValidWebhook(rawBody, signature) {
  if (!config.paystack.secretKey || !signature || !rawBody) return false;
  const hash = crypto.createHmac('sha512', config.paystack.secretKey).update(rawBody).digest('hex');
  const a = Buffer.from(hash);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { initialize, verify, isValidWebhook };
