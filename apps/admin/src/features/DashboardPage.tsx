import { motion } from 'motion/react';
import { Link } from 'react-router';
import { can, todayIn, type DashboardStats, type ForecastNight, type Permission } from '@grandhaven/shared';
import { Alert, cn, Skeleton } from '@grandhaven/shared/ui';
import { formatMoney, formatShortDate, plural, useSiteConfig } from '@grandhaven/shared/client';
import { useBookings, useCan, useStaff, useStats } from './queries';
import { BookingActions } from './BookingActions';
import { PageHeader, Panel } from './PageHeader';

interface StatCard {
  label: string;
  value: string;
  sub: string;
  to?: string;
  /** Shown only to roles with this permission (the dashboard itself needs dashboard.view). */
  permission?: Permission;
  tone?: 'danger' | 'warn';
}

function statCards(s: DashboardStats, currency: string): StatCard[] {
  return [
    { label: 'Occupancy tonight', value: `${s.occupancyPct}%`, sub: `${s.occupiedTonight} of ${s.totalRooms} rooms` },
    {
      label: 'Guests in house',
      value: String(s.guestsInHouse),
      sub: `${plural(s.inHouse, 'stay')} checked in`,
      to: '/bookings?view=inhouse',
      permission: 'bookings.view',
    },
    {
      label: 'Rooms free tonight',
      value: String(s.roomsFreeTonight),
      sub: 'Can still be sold',
      to: '/rooms',
      permission: 'rooms.view',
    },
    {
      label: 'Arrivals today',
      value: String(s.arrivalsToday),
      sub: 'View arrivals',
      to: '/bookings?view=arrivals',
      permission: 'bookings.view',
    },
    {
      label: 'Departures today',
      value: String(s.departuresToday),
      sub: 'View departures',
      to: '/bookings?view=departures',
      permission: 'bookings.view',
    },
    {
      label: 'Awaiting payment',
      value: String(s.pendingPayment),
      sub: 'Online holds',
      to: '/bookings?status=pending_payment',
      permission: 'bookings.view',
    },
    { label: 'Revenue this month', value: formatMoney(s.revenueThisMonth, currency), sub: 'Paid bookings' },
    { label: 'Outstanding balance', value: formatMoney(s.outstandingBalance, currency), sub: 'Confirmed but unpaid' },
    {
      label: 'Remitted today',
      value: formatMoney(s.remittedToday, currency),
      sub: 'Confirmed takings',
      to: '/finance',
      permission: 'finance.view',
    },
    {
      label: 'Awaiting check',
      value: String(s.remittancesPending),
      sub: 'Remittances to confirm',
      to: '/remittances',
      permission: 'remittances.review',
      tone: s.remittancesPending ? 'warn' : undefined,
    },
    {
      label: 'Running low',
      value: String(s.lowStockItems),
      sub: 'Products to reorder',
      to: '/inventory',
      permission: 'inventory.view',
      tone: s.lowStockItems ? 'warn' : undefined,
    },
    {
      label: 'Finished',
      value: String(s.outOfStockItems),
      sub: 'Out of stock',
      to: '/inventory',
      permission: 'inventory.view',
      tone: s.outOfStockItems ? 'danger' : undefined,
    },
    {
      label: 'Unread messages',
      value: String(s.unreadMessages),
      sub: 'From the contact form',
      to: '/messages',
      permission: 'messages.view',
    },
    {
      label: 'Rooms to clean',
      value: String(s.roomsToClean),
      sub: 'Open the room board',
      to: '/rooms',
      permission: 'rooms.view',
    },
    {
      label: 'Out of order',
      value: String(s.roomsOutOfOrder),
      sub: 'Not for sale',
      to: '/rooms',
      permission: 'rooms.view',
    },
  ];
}

export default function DashboardPage() {
  const stats = useStats();
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const role = useStaff()?.role;
  const canBookings = can(role, 'bookings.view');

  return (
    <>
      <PageHeader eyebrow={stats.data ? formatShortDate(stats.data.today) : 'Today'} title="Dashboard" />
      {stats.error && <Alert tone="error">{stats.error.message}</Alert>}
      {stats.isPending ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : (
        stats.data && (
          <>
            <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4" aria-label="Key figures">
              {statCards(stats.data, currency)
                .filter((card) => !card.permission || can(role, card.permission))
                .map((card, i) => (
                  <motion.li
                    key={card.label}
                    className="min-w-0"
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
      {canBookings && (
        <div className="mt-8 grid gap-8 2xl:grid-cols-2">
          <Panel title="Arriving today">
            <TodayList view="arrivals" empty="No arrivals expected today." currency={currency} />
          </Panel>
          <Panel title="Departing today">
            <TodayList view="departures" empty="No one is due to check out." currency={currency} />
          </Panel>
        </div>
      )}
    </>
  );
}

function StatCardView({ card }: { card: StatCard }) {
  const body = (
    <>
      <p className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{card.label}</p>
      <p
        className={cn(
          'mt-3 font-display text-2xl font-semibold tabular-nums break-words sm:text-4xl',
          card.tone === 'danger' && 'text-danger',
          card.tone === 'warn' && 'text-warn',
        )}
      >
        {card.value}
      </p>
      <p className="mt-1 text-xs text-muted">{card.sub}</p>
    </>
  );
  const box = 'block h-full rounded-3xl bg-white p-5 shadow-sm ring-1 ring-ink/5';
  return card.to ? (
    <Link
      to={card.to}
      className={cn(box, 'transition hover:-translate-y-0.5 hover:shadow-md hover:ring-accent-400/50')}
    >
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
      <div className="-mx-2 relative overflow-x-auto px-2">
        <div role="img" aria-label={summary} className="flex h-52 min-w-[540px] items-end gap-1.5 sm:gap-3">
          {nights.map((n, i) => (
            <div key={n.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2" aria-hidden>
              <span className="text-[10px] font-semibold text-muted sm:text-xs">{pct(n)}%</span>
              <motion.div
                className={cn('w-full rounded-t-lg', i === 0 ? 'bg-accent-400' : 'bg-deep-700')}
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(pct(n), 2)}%` }}
                transition={{ delay: 0.2 + i * 0.04, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              />
              <span className="text-[10px] whitespace-nowrap text-muted sm:text-xs">{formatShortDate(n.date)}</span>
            </div>
          ))}
        </div>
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

function TodayList({ view, empty, currency }: { view: 'arrivals' | 'departures'; empty: string; currency: string }) {
  const bookings = useBookings({ view });
  const today = todayIn(useSiteConfig()?.hotel.timezone ?? 'Africa/Lagos');
  const canManage = useCan('bookings.manage');
  if (bookings.isPending) return <Skeleton className="h-20" />;
  if (bookings.error) return <Alert tone="error">{bookings.error.message}</Alert>;
  const list = bookings.data.bookings;
  if (list.length === 0) return <p className="text-sm text-muted">{empty}</p>;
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
            {b.assignedRooms.length > 0 && (
              <p className="text-sm font-semibold text-deep-700">
                Room {b.assignedRooms.map((r) => r.number).join(', ')}
                {b.checkOut < today && (
                  <span className="ml-2 text-danger">Overdue: due {formatShortDate(b.checkOut)}</span>
                )}
              </p>
            )}
          </div>
          {canManage && <BookingActions booking={b} currency={currency} />}
        </li>
      ))}
    </ul>
  );
}
