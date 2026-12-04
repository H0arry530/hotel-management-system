import { RefreshCw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  BOOKING_STATUSES,
  BOOKING_VIEW_LABELS,
  BOOKING_VIEWS,
  PAYMENT_METHOD_LABELS,
  STATUS_LABELS,
  type BookingStatus,
  type BookingView,
} from '../../../shared/constants';
import type { AdminBooking } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Field';
import { Skeleton } from '../../components/ui/Spinner';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { formatDate, formatMoney, plural } from '../../lib/format';
import { useBookings } from './api';
import { BookingActions } from './BookingActions';
import { guestWhatsApp } from './bookingRules';
import { PageHeader } from './PageHeader';

const isView = (v: string | null): v is BookingView => BOOKING_VIEWS.includes(v as BookingView);
const isStatus = (v: string | null): v is BookingStatus => BOOKING_STATUSES.includes(v as BookingStatus);

export default function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const view = isView(params.get('view')) ? (params.get('view') as BookingView) : undefined;
  const status = isStatus(params.get('status')) ? (params.get('status') as BookingStatus) : undefined;
  const q = params.get('q') ?? '';

  const [search, setSearch] = useState(q);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (debouncedSearch) next.set('q', debouncedSearch);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [debouncedSearch, setParams]);

  function setFilter(key: 'view' | 'status', value: string) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  }

  const bookings = useBookings({ view, status, q: q || undefined });
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';

  return (
    <>
      <PageHeader
        eyebrow="Reservations"
        title="Bookings"
        actions={
          <Button variant="outline" size="sm" onClick={() => void bookings.refetch()} loading={bookings.isFetching}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_auto_auto]" role="search">
        <label className="relative">
          <span className="sr-only">Search bookings</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            type="search"
            className="pl-10"
            placeholder="Search name, email, phone, reference…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">Show</span>
          <Select value={view ?? ''} onChange={(e) => setFilter('view', e.target.value)}>
            <option value="">All bookings</option>
            {BOOKING_VIEWS.map((v) => (
              <option key={v} value={v}>
                {BOOKING_VIEW_LABELS[v]}
              </option>
            ))}
          </Select>
        </label>
        <label>
          <span className="sr-only">Status</span>
          <Select value={status ?? ''} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">Any status</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div aria-live="polite" className="sr-only">
        {bookings.data && plural(bookings.data.bookings.length, 'booking')} found
      </div>
      {bookings.error && <Alert tone="error">{bookings.error.message}</Alert>}
      {bookings.isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : bookings.data?.bookings.length === 0 ? (
        <p className="rounded-3xl bg-white p-10 text-center text-muted ring-1 ring-ink/5">No bookings found.</p>
      ) : (
        bookings.data && <BookingList bookings={bookings.data.bookings} currency={currency} />
      )}
    </>
  );
}

const COLUMNS =
  'md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_auto_minmax(0,1.6fr)] md:gap-5';

/** One responsive list: stacked cards on phones, table-like rows on wider screens. */
function BookingList({ bookings, currency }: { bookings: AdminBooking[]; currency: string }) {
  return (
    <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-ink/5">
      <div
        aria-hidden
        className={`hidden border-b border-ink/5 px-5 py-4 text-xs font-semibold tracking-[0.1em] text-muted uppercase ${COLUMNS}`}
      >
        <span>Guest</span>
        <span>Room</span>
        <span>Stay</span>
        <span>Amount</span>
        <span>Status</span>
        <span />
      </div>
      <ul className="divide-y divide-ink/5" aria-label="Bookings">
        {bookings.map((b) => (
          <li key={b.id} className={`flex flex-col gap-4 px-5 py-5 text-sm ${COLUMNS} md:items-start`}>
            <div className="flex items-start justify-between gap-3">
              <GuestCell booking={b} />
              <span className="md:hidden">
                <StatusBadge status={b.status} />
              </span>
            </div>
            <div>
              {b.roomName}
              {b.rooms > 1 && ` × ${b.rooms}`}
              <p className="text-xs text-muted">{plural(b.guests, 'guest')}</p>
            </div>
            <div>
              <StayCell booking={b} />
            </div>
            <AmountCell booking={b} currency={currency} />
            <div className="hidden md:block">
              <StatusBadge status={b.status} />
            </div>
            <BookingActions booking={b} currency={currency} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function GuestCell({ booking: b }: { booking: AdminBooking }) {
  const flagged = b.adminNotes.includes('PAID BUT NOT CONFIRMED');
  return (
    <div className="min-w-0">
      <p className="font-mono text-xs text-brass-600">{b.reference}</p>
      <p className="font-semibold">{b.guestName}</p>
      <p className="text-xs text-muted">
        <a className="hover:text-ink" href={`mailto:${b.guestEmail}`}>
          {b.guestEmail}
        </a>
        <br />
        <a className="hover:text-ink" href={guestWhatsApp(b.guestPhone)} target="_blank" rel="noopener noreferrer">
          {b.guestPhone}
        </a>{' '}
        · {b.source === 'walk_in' ? 'Walk-in' : 'Online'}
      </p>
      {b.specialRequests && <p className="mt-1 text-xs text-ink-soft">Request: {b.specialRequests}</p>}
      {b.adminNotes && (
        <p
          className={
            flagged
              ? 'mt-2 rounded-lg bg-danger/10 px-2 py-1 text-xs font-semibold text-danger'
              : 'mt-1 text-xs text-warn'
          }
        >
          {b.adminNotes}
        </p>
      )}
    </div>
  );
}

function StayCell({ booking: b }: { booking: AdminBooking }) {
  return (
    <>
      {formatDate(b.checkIn)}
      <br />→ {formatDate(b.checkOut)}
      <p className="text-xs text-muted">{plural(b.nights, 'night')}</p>
    </>
  );
}

function AmountCell({ booking: b, currency }: { booking: AdminBooking; currency: string }) {
  return (
    <div>
      <p className="font-semibold">{formatMoney(b.totalAmount, currency)}</p>
      <p className="text-xs text-muted">
        {b.paymentStatus === 'paid' ? '✔ Paid' : 'Unpaid'} · {PAYMENT_METHOD_LABELS[b.paymentMethod]}
      </p>
    </div>
  );
}
