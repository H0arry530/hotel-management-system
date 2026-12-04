import { motion } from 'motion/react';
import { Link } from 'react-router';
import type { DashboardStats, ForecastNight } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Skeleton } from '../../components/ui/Spinner';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { cn } from '../../lib/cn';
import { formatMoney, formatShortDate, plural } from '../../lib/format';
import { useBookings, useStats } from './api';
import { BookingActions } from './BookingActions';
import { PageHeader, Panel } from './PageHeader';

interface StatCard {
  label: string;
  value: string;
  sub: string;
  to?: string;
}

function statCards(s: DashboardStats, currency: string): StatCard[] {
  return [
    { label: 'Occupancy tonight', value: `${s.occupancyPct}%`, sub: `${s.occupiedTonight} of ${s.totalRooms} rooms` },
    {
      label: 'Arrivals today',
      value: String(s.arrivalsToday),
      sub: 'View arrivals',
      to: '/admin/bookings?view=arrivals',
    },
    {
      label: 'Departures today',
      value: String(s.departuresToday),
      sub: 'View departures',
      to: '/admin/bookings?view=departures',
    },
    { label: 'Guests in house', value: String(s.inHouse), sub: 'Checked in now', to: '/admin/bookings?view=inhouse' },
    {
      label: 'Awaiting payment',
      value: String(s.pendingPayment),
      sub: 'Online holds',
      to: '/admin/bookings?status=pending_payment',
    },
    { label: 'Revenue this month', value: formatMoney(s.revenueThisMonth, currency), sub: 'Paid bookings' },
    { label: 'Outstanding balance', value: formatMoney(s.outstandingBalance, currency), sub: 'Confirmed but unpaid' },
    { label: 'Unread messages', value: String(s.unreadMessages), sub: 'From the contact form', to: '/admin/messages' },
  ];
}

export default function DashboardPage() {
  const stats = useStats();
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';

  return (
    <>
      <PageHeader eyebrow={stats.data ? formatShortDate(stats.data.today) : 'Today'} title="Dashboard" />
      {stats.error && <Alert tone="error">{stats.error.message}</Alert>}
      {stats.isPending ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : (
        stats.data && (
          <>
            <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Key figures">
              {statCards(stats.data, currency).map((card, i) => (
                <motion.li
                  key={card.label}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                >
                  <StatCardView card={card} />
                </motion.li>
              ))}
            </ul>
            <Panel title="Occupancy: next 14 nights" className="mt-8">
              <OccupancyChart nights={stats.data.forecast} />
            </Panel>
          </>
        )
      )}
      <Panel title="Arriving today" className="mt-8">
        <Arrivals currency={currency} />
      </Panel>
    </>
  );
}

function StatCardView({ card }: { card: StatCard }) {
  const body = (
    <>
      <p className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{card.label}</p>
      <p className="mt-3 font-display text-4xl font-semibold">{card.value}</p>
      <p className="mt-1 text-xs text-muted">{card.sub}</p>
    </>
  );
  const box = 'block h-full rounded-3xl bg-white p-5 shadow-sm ring-1 ring-ink/5';
  return card.to ? (
    <Link to={card.to} className={cn(box, 'transition hover:-translate-y-0.5 hover:shadow-md hover:ring-brass-400/50')}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

function OccupancyChart({ nights }: { nights: ForecastNight[] }) {
  const pct = (n: ForecastNight) => (n.total ? Math.round((n.occupied / n.total) * 100) : 0);
  const busiest = nights.reduce<ForecastNight | null>((best, n) => (!best || pct(n) > pct(best) ? n : best), null);
  const summary = busiest
    ? `Occupancy over the next ${nights.length} nights, busiest ${formatShortDate(busiest.date)} at ${pct(busiest)}%.`
    : 'No occupancy data.';
  return (
    <>
      <div role="img" aria-label={summary} className="flex h-52 items-end gap-1.5 sm:gap-3">
        {nights.map((n, i) => (
          <div key={n.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2" aria-hidden>
            <span className="text-[10px] font-semibold text-muted sm:text-xs">{pct(n)}%</span>
            <motion.div
              className={cn('w-full rounded-t-lg', i === 0 ? 'bg-brass-400' : 'bg-forest-700')}
              initial={{ height: 0 }}
              animate={{ height: `${Math.max(pct(n), 2)}%` }}
              transition={{ delay: 0.2 + i * 0.04, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
            <span className="text-[10px] whitespace-nowrap text-muted sm:text-xs">{formatShortDate(n.date)}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Occupancy by night</caption>
        <thead>
          <tr>
            <th>Night</th>
            <th>Rooms taken</th>
          </tr>
        </thead>
        <tbody>
          {nights.map((n) => (
            <tr key={n.date}>
              <td>{formatShortDate(n.date)}</td>
              <td>
                {n.occupied} of {n.total} ({pct(n)}%)
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Arrivals({ currency }: { currency: string }) {
  const arrivals = useBookings({ view: 'arrivals' });
  if (arrivals.isPending) return <Skeleton className="h-20" />;
  if (arrivals.error) return <Alert tone="error">{arrivals.error.message}</Alert>;
  const list = arrivals.data.bookings;
  if (list.length === 0) return <p className="text-sm text-muted">No arrivals expected today.</p>;
  return (
    <ul className="divide-y divide-ink/5">
      {list.map((b) => (
        <li key={b.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div>
            <p className="font-semibold">{b.guestName}</p>
            <p className="text-sm text-muted">
              {b.roomName}
              {b.rooms > 1 && ` × ${b.rooms}`} · {plural(b.nights, 'night')} · {formatMoney(b.totalAmount, currency)}{' '}
              {b.paymentStatus === 'paid' ? '(paid)' : '(unpaid)'}
            </p>
          </div>
          <BookingActions booking={b} currency={currency} />
        </li>
      ))}
    </ul>
  );
}
