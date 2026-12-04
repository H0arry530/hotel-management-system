import { useMutation } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, Hourglass, Mail, Printer, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router';
import { PAYMENT_METHOD_LABELS } from '../../../shared/constants';
import type { PublicBooking, SiteConfig } from '../../../shared/types';
import { WhatsAppIcon } from '../../components/layout/WhatsAppButton';
import { Alert } from '../../components/ui/Alert';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { api } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatDate, formatMoney, plural, whatsappLink } from '../../lib/format';
import { goToPayment } from '../../lib/payment';
import { statusMessage, type StatusTone } from './statusMessage';

const ICONS: Record<StatusTone, typeof CircleCheck> = {
  success: CircleCheck,
  pending: Hourglass,
  problem: CircleAlert,
  neutral: Sparkles,
};
const ICON_STYLES: Record<StatusTone, string> = {
  success: 'bg-success/10 text-success',
  pending: 'bg-warn/10 text-warn',
  problem: 'bg-danger/10 text-danger',
  neutral: 'bg-brass-400/15 text-brass-600',
};

interface BookingDetailsProps {
  booking: PublicBooking;
  config: SiteConfig;
  justBooked?: boolean;
  justPaid?: boolean;
}

export function BookingDetails({ booking: b, config, justBooked, justPaid }: BookingDetailsProps) {
  const navigate = useNavigate();
  const { hotel } = config;
  const currency = hotel.currency;
  const message = statusMessage(b, { justBooked, justPaid, currency });
  const Icon = ICONS[message.tone];
  const paid = b.paymentStatus === 'paid';
  const canPay = !paid && (b.status === 'pending_payment' || b.status === 'confirmed');

  const pay = useMutation({
    mutationFn: () => api.payBooking(b.reference, b.guestEmail),
    onSuccess: ({ paymentUrl }) => goToPayment(paymentUrl, navigate),
  });

  const chatText = `Hello ${hotel.name}, I'm ${b.guestName}. My booking reference is ${b.reference} (${b.checkIn} to ${b.checkOut}).`;

  const details: [string, string][] = [
    ['Guest', b.guestName],
    ['Room', `${b.roomName}${b.rooms > 1 ? ` × ${b.rooms}` : ''}`],
    ['Check-in', `${formatDate(b.checkIn)} · from ${hotel.checkInTime}`],
    ['Check-out', `${formatDate(b.checkOut)} · by ${hotel.checkOutTime}`],
    ['Stay', `${plural(b.nights, 'night')} · ${plural(b.guests, 'guest')}`],
    ['Total', formatMoney(b.totalAmount, currency)],
    ['Payment', `${paid ? 'Paid' : 'Not paid yet'} · ${PAYMENT_METHOD_LABELS[b.paymentMethod]}`],
    ['Phone', b.guestPhone],
  ];

  return (
    <article
      aria-labelledby="booking-title"
      className="overflow-hidden rounded-3xl bg-white shadow-[0_12px_40px_-12px_rgba(18,22,28,0.18)]"
    >
      <header className="flex flex-col items-center gap-4 bg-sand-100 px-6 py-10 text-center">
        <motion.span
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 16 }}
          className={cn('grid size-16 place-items-center rounded-full', ICON_STYLES[message.tone])}
        >
          <Icon aria-hidden className="size-8" />
        </motion.span>
        <h1 id="booking-title" className="text-4xl font-semibold">
          {message.title}
        </h1>
        <p className="max-w-md text-muted">{message.detail}</p>
        <p className="flex flex-wrap items-center justify-center gap-2 text-sm">
          Booking reference
          <span className="rounded-lg bg-white px-2.5 py-1 font-mono font-semibold tracking-wider">{b.reference}</span>
          <StatusBadge status={b.status} />
        </p>
      </header>

      <motion.dl
        className="grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2 sm:p-10"
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.05, delayChildren: 0.15 } } }}
      >
        {details.map(([label, value]) => (
          <motion.div key={label} variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}>
            <dt className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{label}</dt>
            <dd className="mt-1 font-medium">{value}</dd>
          </motion.div>
        ))}
        {b.specialRequests && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">Special requests</dt>
            <dd className="mt-1 font-medium">{b.specialRequests}</dd>
          </div>
        )}
      </motion.dl>

      <footer className="no-print flex flex-col gap-4 border-t border-ink/10 p-6 sm:p-10">
        {pay.isError && <Alert tone="error">{pay.error.message}</Alert>}
        <div className="flex flex-wrap gap-3">
          {canPay && (
            <Button variant="accent" loading={pay.isPending} onClick={() => pay.mutate()}>
              Pay {formatMoney(b.totalAmount, currency)} now
            </Button>
          )}
          <a
            href={whatsappLink(hotel.whatsapp, chatText)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: 'whatsapp' })}
          >
            <WhatsAppIcon className="size-4" /> Chat about this booking
          </a>
          <a
            href={`mailto:${hotel.email}?subject=${encodeURIComponent(`Booking ${b.reference}`)}`}
            className={buttonClass({ variant: 'outline' })}
          >
            <Mail aria-hidden className="size-4" /> Email us
          </a>
          <Button variant="ghost" onClick={() => window.print()}>
            <Printer aria-hidden className="size-4" /> Print
          </Button>
        </div>
        <p className="text-xs text-muted">
          {hotel.address} · To change or cancel, message us on WhatsApp or email {hotel.email} with your reference.
        </p>
      </footer>
    </article>
  );
}
