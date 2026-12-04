import nodemailer from 'nodemailer';
import type { ContactRequest } from '../shared/schemas.js';
import type { Config } from './config.js';
import type { BookingWithRoom } from './db.js';

export interface Mailer {
  /** Booking confirmed: tells the guest and alerts the hotel. */
  bookingConfirmed(b: BookingWithRoom): Promise<void>;
  /** Payment arrived after the hold ended and the room was re-let: tells both sides. */
  paymentNeedsAttention(b: BookingWithRoom): Promise<void>;
  contactReceived(m: ContactRequest): Promise<void>;
}

interface Email {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function createMailer(config: Config): Mailer {
  const { smtp, hotel } = config;
  const transport = smtp.host
    ? nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
      })
    : null;

  async function send(email: Email) {
    if (!transport) {
      console.log(`\n[email -> ${email.to}] ${email.subject}\n${email.text}\n`);
      return;
    }
    try {
      await transport.sendMail({ from: smtp.from, ...email });
    } catch (err) {
      // Email is best-effort: a failed email must never fail a booking or payment.
      console.error('Email failed:', err instanceof Error ? err.message : err);
    }
  }

  const money = (n: number) => `${hotel.currency} ${n.toLocaleString('en-NG')}`;
  const whatsapp = (text?: string) =>
    `https://wa.me/${hotel.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

  const summary = (b: BookingWithRoom) =>
    [
      `Booking reference: ${b.reference}`,
      `Room: ${b.room_name} x ${b.rooms}`,
      `Check-in: ${b.check_in} (from ${hotel.checkInTime})`,
      `Check-out: ${b.check_out} (by ${hotel.checkOutTime})`,
      `Nights: ${b.nights}  Guests: ${b.guests}`,
      `Total: ${money(b.total_amount)}`,
      `Payment: ${b.payment_status === 'paid' ? 'Paid' : 'To be paid at the hotel'}`,
    ].join('\n');

  return {
    async bookingConfirmed(b) {
      const wa = whatsapp(`Hello, I have a booking (${b.reference}).`);
      const manage = `${config.baseUrl}/booking?ref=${encodeURIComponent(b.reference)}&email=${encodeURIComponent(b.guest_email)}`;
      const text =
        `Dear ${b.guest_name},\n\nThank you for booking with ${hotel.name}. Your reservation is confirmed.\n\n` +
        `${summary(b)}\n\nView your booking: ${manage}\n\nQuestions? Email ${hotel.email} or WhatsApp us: ${wa}\n\n` +
        `${hotel.name}\n${hotel.address}`;
      const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1d2430">
        <h2 style="color:#1f3a33">${esc(hotel.name)}</h2>
        <p>Dear ${esc(b.guest_name)},</p>
        <p>Thank you for booking with us. Your reservation is <b>confirmed</b>.</p>
        <pre style="background:#f5f1ea;padding:14px;border-radius:8px;font-family:inherit;white-space:pre-wrap">${esc(summary(b))}</pre>
        <p><a href="${esc(manage)}">View your booking</a></p>
        <p>Questions? Email <a href="mailto:${esc(hotel.email)}">${esc(hotel.email)}</a> or <a href="${esc(wa)}">chat with us on WhatsApp</a>.</p>
        <p style="color:#667">${esc(hotel.address)}</p></div>`;
      await send({ to: b.guest_email, subject: `Booking confirmed - ${b.reference} - ${hotel.name}`, text, html });
      await send({
        to: hotel.email,
        subject: `New booking ${b.reference} (${b.payment_status})`,
        text: `New booking from ${b.guest_name} <${b.guest_email}>, ${b.guest_phone}\n\n${summary(b)}\n\nRequests: ${b.special_requests || '-'}`,
      });
    },

    async paymentNeedsAttention(b) {
      await send({
        to: b.guest_email,
        subject: `Payment received - action needed - ${b.reference} - ${hotel.name}`,
        text:
          `Dear ${b.guest_name},\n\nWe received your payment of ${money(b.total_amount)} for booking ${b.reference}, ` +
          `but it arrived after the room hold had ended and the room is no longer available for your dates.\n\n` +
          `We will contact you shortly to offer another room or a full refund. You can also reach us at ${hotel.email} ` +
          `or on WhatsApp: ${whatsapp()}\n\nWe're sorry for the trouble.\n\n${hotel.name}`,
      });
      await send({
        to: hotel.email,
        subject: `ACTION NEEDED: ${b.reference} paid but room no longer available`,
        text:
          `${b.guest_name} <${b.guest_email}>, ${b.guest_phone} paid ${money(b.total_amount)} after the payment hold ended, ` +
          `and the room had been booked by someone else. Refund the guest or offer another room.\n\n${summary(b)}`,
      });
    },

    async contactReceived(m) {
      await send({
        to: hotel.email,
        subject: `Website enquiry from ${m.name}`,
        text: `From: ${m.name} <${m.email}> ${m.phone}\n\n${m.message}`,
      });
    },
  };
}
