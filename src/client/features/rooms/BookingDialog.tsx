import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Hotel } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { addDays, isIsoDate, nightsBetween, todayLocal } from '../../../shared/dates';
import { bookingRequestSchema, type BookingRequest } from '../../../shared/schemas';
import type { RoomOffer, SiteConfig } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { api, ApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatDate, formatMoney, plural } from '../../lib/format';
import { goToPayment } from '../../lib/payment';
import { readJson, writeJson } from '../../lib/storage';
import { useQuote } from './queries';
import type { StaySearch } from './useStaySearch';

const SAVED_GUEST_KEY = 'hb_guest';
interface SavedGuest {
  name: string;
  email: string;
  phone: string;
}

interface BookingDialogProps {
  room: RoomOffer | null;
  search: StaySearch;
  config: SiteConfig;
  onClose: () => void;
}

export function BookingDialog({ room, search, config, onClose }: BookingDialogProps) {
  return (
    <Dialog
      open={room !== null}
      onClose={onClose}
      title={room?.name ?? ''}
      description="Book your stay: no account needed."
      className="sm:max-w-3xl"
      media={
        room?.imageUrl ? (
          <div className="h-40 overflow-hidden sm:h-48">
            <img src={room.imageUrl} alt="" className="size-full object-cover" />
          </div>
        ) : undefined
      }
    >
      {/* Keyed so each room opens with a fresh form. */}
      {room && <BookingForm key={room.id} room={room} search={search} config={config} />}
    </Dialog>
  );
}

function BookingForm({ room, search, config }: { room: RoomOffer; search: StaySearch; config: SiteConfig }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const saved = readJson<SavedGuest>(SAVED_GUEST_KEY, { name: '', email: '', phone: '' });
  const currency = config.hotel.currency;

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(bookingRequestSchema),
    defaultValues: {
      roomTypeId: room.id,
      checkIn: search.checkIn,
      checkOut: search.checkOut,
      guests: search.guests,
      rooms: room.roomsNeeded,
      ...saved,
      specialRequests: '',
      paymentMethod: 'paystack',
    },
  });

  const [checkIn, checkOut, rooms, guests, paymentMethod] = useWatch({
    control,
    name: ['checkIn', 'checkOut', 'rooms', 'guests', 'paymentMethod'],
  });
  const roomCount = Math.max(1, Number(rooms) || 1);
  const guestCount = Math.max(1, Number(guests) || 1);
  const datesValid = isIsoDate(checkIn) && isIsoDate(checkOut) && checkOut > checkIn;

  const quoteInput = useDebouncedValue(
    datesValid ? { roomTypeId: room.id, checkIn, checkOut, rooms: roomCount } : null,
    200,
  );
  const quote = useQuote(quoteInput);
  const tooFew = quote.data !== undefined && quote.data.available < roomCount;
  const tooManyGuests = guestCount > room.capacity * roomCount;

  const createBooking = useMutation({
    mutationFn: api.createBooking,
    onSuccess: ({ booking, paymentUrl }) => {
      if (paymentUrl) {
        goToPayment(paymentUrl, navigate);
        return;
      }
      const params = new URLSearchParams({ ref: booking.reference, email: booking.guestEmail, new: '1' });
      void navigate(`/booking?${params}`);
    },
    onError: (err) => {
      // Someone else may have just taken the room: refresh what's shown.
      if (err instanceof ApiError && err.status === 409) void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });

  function onSubmit(values: BookingRequest) {
    writeJson(SAVED_GUEST_KEY, { name: values.name, email: values.email, phone: values.phone } satisfies SavedGuest);
    createBooking.mutate(values);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-8 md:grid-cols-[1fr_17rem]">
      <div className="flex flex-col gap-5">
        {createBooking.error && <Alert tone="error">{createBooking.error.message}</Alert>}

        <div className="grid grid-cols-2 gap-4">
          <Field label="Check-in" error={errors.checkIn?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="date"
                min={todayLocal()}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('checkIn', {
                  onChange: (e: { target: { value: string } }) => {
                    const value = e.target.value;
                    if (isIsoDate(value) && getValues('checkOut') <= value) setValue('checkOut', addDays(value, 1));
                  },
                })}
              />
            )}
          </Field>
          <Field label="Check-out" error={errors.checkOut?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="date"
                min={isIsoDate(checkIn) ? addDays(checkIn, 1) : undefined}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('checkOut')}
              />
            )}
          </Field>
          <Field label="Guests" error={errors.guests?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={40}
                inputMode="numeric"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('guests')}
              />
            )}
          </Field>
          <Field label="Rooms" error={errors.rooms?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={10}
                inputMode="numeric"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('rooms')}
              />
            )}
          </Field>
        </div>

        <Field label="Full name" error={errors.name?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoComplete="name"
              data-autofocus
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...register('name')}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" error={errors.email?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="email"
                autoComplete="email"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('email')}
              />
            )}
          </Field>
          <Field label="Phone / WhatsApp" error={errors.phone?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="tel"
                autoComplete="tel"
                placeholder="+234…"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...register('phone')}
              />
            )}
          </Field>
        </div>
        <Field label="Special requests (optional)" error={errors.specialRequests?.message}>
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              rows={3}
              placeholder="Late arrival, airport pickup, extra bed…"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...register('specialRequests')}
            />
          )}
        </Field>

        <fieldset>
          <legend className="text-xs font-semibold tracking-[0.08em] text-ink-soft uppercase">Payment</legend>
          <div className="mt-2 grid gap-3">
            <PayOption
              value="paystack"
              checked={paymentMethod === 'paystack'}
              icon={<CreditCard aria-hidden className="size-5" />}
              title="Pay now, securely"
              text="Card, bank transfer or USSD via Paystack. Instant confirmation."
              {...register('paymentMethod')}
            />
            {config.allowPayAtHotel && (
              <PayOption
                value="pay_at_hotel"
                checked={paymentMethod === 'pay_at_hotel'}
                icon={<Hotel aria-hidden className="size-5" />}
                title="Reserve now, pay at the hotel"
                text="Your room is held; pay when you arrive."
                {...register('paymentMethod')}
              />
            )}
          </div>
        </fieldset>
      </div>

      <aside
        className="flex h-fit flex-col gap-3 rounded-2xl bg-sand-100 p-5 md:sticky md:top-0"
        aria-label="Booking summary"
      >
        <SummaryRow label="Room" value={room.name} />
        <SummaryRow
          label="Dates"
          value={
            datesValid
              ? `${formatDate(checkIn, { year: undefined })} → ${formatDate(checkOut, { year: undefined })}`
              : '—'
          }
        />
        <SummaryRow label="Price / night" value={formatMoney(room.pricePerNight, currency)} />
        <SummaryRow
          label="Nights × rooms"
          value={datesValid ? `${nightsBetween(checkIn, checkOut)} × ${roomCount}` : '—'}
        />
        <div className="mt-1 flex items-baseline justify-between border-t border-ink/10 pt-3">
          <span className="font-semibold">Total</span>
          <span className="font-display text-3xl font-semibold" aria-live="polite">
            {quote.data && datesValid ? formatMoney(quote.data.total, currency) : '—'}
          </span>
        </div>
        <p className="min-h-10 text-xs text-muted" aria-live="polite">
          {quote.isError && quote.error.message}
          {quote.data &&
            !quote.isError &&
            (tooFew
              ? quote.data.available === 0
                ? 'Sold out for these dates.'
                : `Only ${plural(quote.data.available, 'room')} left for these dates.`
              : `✓ Available (${quote.data.available} left)`)}
          {tooManyGuests && ` This room sleeps ${room.capacity} per room; add a room.`}
        </p>
        <Button
          type="submit"
          variant="accent"
          size="lg"
          loading={createBooking.isPending}
          disabled={!datesValid || tooFew || tooManyGuests}
          className="w-full"
        >
          {paymentMethod === 'paystack' ? 'Continue to payment' : 'Confirm reservation'}
        </Button>
      </aside>
    </form>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

type PayOptionProps = ComponentProps<'input'> & {
  value: string;
  checked: boolean;
  icon: ReactNode;
  title: string;
  text: string;
};

function PayOption({ checked, icon, title, text, ...input }: PayOptionProps) {
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-3 rounded-2xl border p-4 transition',
        checked
          ? 'border-brass-500 bg-brass-400/10 ring-2 ring-brass-400/30'
          : 'border-ink/15 bg-white hover:border-ink/30',
      )}
    >
      <input type="radio" className="sr-only" {...input} />
      <span className={cn('mt-0.5', checked ? 'text-brass-600' : 'text-muted')}>{icon}</span>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted">{text}</span>
      </span>
    </label>
  );
}
