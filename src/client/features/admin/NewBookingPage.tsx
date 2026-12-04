import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { DESK_PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '../../../shared/constants';
import { addDays, isIsoDate, nightsBetween, todayLocal } from '../../../shared/dates';
import { bookingRequestSchema, type BookingRequest, type BookingRequestInput } from '../../../shared/schemas';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/Field';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { formatMoney, plural } from '../../lib/format';
import { useAvailability, useCreateBooking } from './api';
import { PageHeader, Panel } from './PageHeader';

const DESK_LABELS = { ...PAYMENT_METHOD_LABELS, pay_at_hotel: 'Pay later (unpaid)' };

function defaults(): BookingRequestInput {
  const today = todayLocal();
  return {
    checkIn: today,
    checkOut: addDays(today, 1),
    roomTypeId: '',
    rooms: 1,
    guests: 1,
    name: '',
    email: '',
    phone: '',
    specialRequests: '',
    paymentMethod: 'cash',
  };
}

export default function NewBookingPage() {
  // React Hook Form re-registers inputs on render after reset(); the React Compiler's
  // memoization would skip that, so this form component opts out of it.
  'use no memo';
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const create = useCreateBooking();
  const form = useForm<BookingRequestInput, unknown, BookingRequest>({
    resolver: zodResolver(bookingRequestSchema),
    defaultValues: defaults(),
  });
  const { errors } = form.formState;
  const [checkIn, checkOut, roomTypeId, rooms] = useWatch({
    control: form.control,
    name: ['checkIn', 'checkOut', 'roomTypeId', 'rooms'],
  });

  const datesValid = isIsoDate(checkIn) && isIsoDate(checkOut) && checkOut > checkIn;
  const availability = useAvailability(checkIn, checkOut, datesValid);
  const roomTypes = availability.data?.roomTypes ?? [];
  const selected = roomTypes.find((r) => r.id === Number(roomTypeId));
  const nights = datesValid ? nightsBetween(checkIn, checkOut) : 0;
  const total = selected ? selected.pricePerNight * nights * Math.max(1, Number(rooms) || 1) : null;

  function onSubmit(values: BookingRequest) {
    create.mutate(values, {
      onSuccess: () => {
        form.reset({ ...form.getValues(), name: '', email: '', phone: '', specialRequests: '' });
      },
    });
  }

  return (
    <>
      <PageHeader eyebrow="Front desk" title="Walk-in or phone booking" />
      <Panel className="max-w-3xl">
        <form noValidate className="flex flex-col gap-5" onSubmit={form.handleSubmit(onSubmit)}>
          <div aria-live="polite">
            {create.isSuccess && (
              <Alert tone="success">
                Booking <b className="font-mono">{create.data.booking.reference}</b> created for{' '}
                {create.data.booking.guestName}.
              </Alert>
            )}
            {create.error && <Alert tone="error">{create.error.message}</Alert>}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Check-in" error={errors.checkIn?.message}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  type="date"
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  {...form.register('checkIn', {
                    onChange: (e: { target: { value: string } }) => {
                      const ci = e.target.value;
                      if (isIsoDate(ci) && form.getValues('checkOut') <= ci) form.setValue('checkOut', addDays(ci, 1));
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
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  {...form.register('checkOut')}
                />
              )}
            </Field>
          </div>

          <Field
            label="Room type"
            error={errors.roomTypeId?.message}
            hint={
              availability.isFetching ? 'Checking availability…' : datesValid ? undefined : 'Choose valid dates first.'
            }
          >
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                disabled={!datesValid}
                {...form.register('roomTypeId')}
              >
                <option value="">{datesValid ? 'Choose a room type' : 'Choose valid dates first'}</option>
                {roomTypes.map((r) => (
                  <option key={r.id} value={r.id} disabled={r.available === 0}>
                    {r.name} · {formatMoney(r.pricePerNight, currency)}/night · {r.available} free
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {availability.error && <Alert tone="error">{availability.error.message}</Alert>}

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Guests" error={errors.guests?.message}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  type="number"
                  min={1}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  {...form.register('guests')}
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
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  {...form.register('rooms')}
                />
              )}
            </Field>
            <Field label="Guest name" error={errors.name?.message}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  autoComplete="off"
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  {...form.register('name')}
                />
              )}
            </Field>
            <Field label="Phone / WhatsApp" error={errors.phone?.message}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  type="tel"
                  autoComplete="off"
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  {...form.register('phone')}
                />
              )}
            </Field>
          </div>
          <Field label="Email" error={errors.email?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="email"
                autoComplete="off"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...form.register('email')}
              />
            )}
          </Field>
          <Field label="Payment" error={errors.paymentMethod?.message}>
            {({ id, describedBy, invalid }) => (
              <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('paymentMethod')}>
                {DESK_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {DESK_LABELS[m]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Notes / requests" error={errors.specialRequests?.message}>
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                rows={3}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...form.register('specialRequests')}
              />
            )}
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/5 pt-5">
            <p className="text-sm text-muted" aria-live="polite">
              {total !== null ? (
                <>
                  Total <b className="text-lg text-ink">{formatMoney(total, currency)}</b> for {plural(nights, 'night')}
                </>
              ) : (
                'Choose a room to see the total.'
              )}
            </p>
            <Button type="submit" size="lg" loading={create.isPending}>
              Create booking
            </Button>
          </div>
        </form>
      </Panel>
    </>
  );
}
