const nodemailer = require('nodemailer');
const config = require('./config');

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

const money = (n) => `${config.hotel.currency} ${Number(n).toLocaleString('en-NG')}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function send({ to, subject, text, html }) {
  if (!transport) {
    console.log(`\n[email -> ${to}] ${subject}\n${text}\n`);
    return;
  }
  try {
    await transport.sendMail({ from: config.smtp.from, to, subject, text, html });
  } catch (err) {
    console.error('Email failed:', err.message);
  }
}

function bookingSummary(b) {
  return [
    `Booking reference: ${b.reference}`,
    `Room: ${b.room_name} x ${b.rooms}`,
    `Check-in: ${b.check_in} (from ${config.hotel.checkInTime})`,
    `Check-out: ${b.check_out} (by ${config.hotel.checkOutTime})`,
    `Nights: ${b.nights}  Guests: ${b.guests}`,
    `Total: ${money(b.total_amount)}`,
    `Payment: ${b.payment_status === 'paid' ? 'Paid' : 'To be paid at the hotel'}`,
  ].join('\n');
}

async function sendBookingConfirmation(b) {
  const h = config.hotel;
  const wa = `https://wa.me/${h.whatsapp}?text=${encodeURIComponent(`Hello, I have a booking (${b.reference}).`)}`;
  const manage = `${config.baseUrl}/booking.html?ref=${encodeURIComponent(b.reference)}&email=${encodeURIComponent(b.guest_email)}`;
  const text = `Dear ${b.guest_name},\n\nThank you for booking with ${h.name}. Your reservation is confirmed.\n\n${bookingSummary(b)}\n\nView your booking: ${manage}\n\nQuestions? Email ${h.email} or WhatsApp us: ${wa}\n\n${h.name}\n${h.address}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1d2430">
    <h2 style="color:#0f3d3e">${esc(h.name)}</h2>
    <p>Dear ${esc(b.guest_name)},</p>
    <p>Thank you for booking with us. Your reservation is <b>confirmed</b>.</p>
    <pre style="background:#f5f1ea;padding:14px;border-radius:8px;font-family:inherit;white-space:pre-wrap">${esc(bookingSummary(b))}</pre>
    <p><a href="${esc(manage)}">View your booking</a></p>
    <p>Questions? Email <a href="mailto:${esc(h.email)}">${esc(h.email)}</a> or <a href="${esc(wa)}">chat with us on WhatsApp</a>.</p>
    <p style="color:#667">${esc(h.address)}</p></div>`;
  await send({ to: b.guest_email, subject: `Booking confirmed - ${b.reference} - ${h.name}`, text, html });
  await send({
    to: h.email,
    subject: `New booking ${b.reference} (${b.payment_status})`,
    text: `New booking from ${b.guest_name} <${b.guest_email}>, ${b.guest_phone}\n\n${bookingSummary(b)}\n\nRequests: ${b.special_requests || '-'}`,
  });
}

// Payment arrived after the hold ran out and the room was re-let: tell both sides.
async function sendPaymentNeedsAttention(b) {
  const h = config.hotel;
  const text = `Dear ${b.guest_name},\n\nWe received your payment of ${money(b.total_amount)} for booking ${b.reference}, `
    + `but it arrived after the room hold had ended and the room is no longer available for your dates.\n\n`
    + `We will contact you shortly to offer another room or a full refund. You can also reach us at ${h.email} `
    + `or on WhatsApp: https://wa.me/${h.whatsapp}\n\nWe're sorry for the trouble.\n\n${h.name}`;
  await send({ to: b.guest_email, subject: `Payment received - action needed - ${b.reference} - ${h.name}`, text });
  await send({
    to: h.email,
    subject: `ACTION NEEDED: ${b.reference} paid but room no longer available`,
    text: `${b.guest_name} <${b.guest_email}>, ${b.guest_phone} paid ${money(b.total_amount)} after the payment hold ended, `
      + `and the room had been booked by someone else. Refund the guest or offer another room.\n\n${bookingSummary(b)}`,
  });
}

async function sendContactNotification(m) {
  await send({
    to: config.hotel.email,
    subject: `Website enquiry from ${m.name}`,
    text: `From: ${m.name} <${m.email}> ${m.phone || ''}\n\n${m.message}`,
  });
}

module.exports = { sendBookingConfirmation, sendPaymentNeedsAttention, sendContactNotification };
