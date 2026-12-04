import { useId, useState } from 'react';
import {
  PAYMENT_METHOD_LABELS,
  todayIn,
  type AdminBooking,
  type BookingUpdate,
  type PaymentMethod,
} from '@grandhaven/shared';
import { formatMoney, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Button, Dialog, Field, Select } from '@grandhaven/shared/ui';
import { canCancel, canMarkPaid, nextAction } from './bookingRules';
import { CheckInDialog } from './CheckInDialog';
import { useCheckOut, useUpdateBooking } from './queries';

const PAID_METHODS = ['cash', 'pos', 'transfer', 'paystack'] as const satisfies readonly PaymentMethod[];

type OpenDialog = 'pay' | 'cancel' | 'check-in' | 'check-out' | null;

/** Front-desk buttons for one booking: the next step (check in/out, confirm), mark paid, cancel. */
export function BookingActions({ booking, currency = 'NGN' }: { booking: AdminBooking; currency?: string }) {
  const config = useSiteConfig();
  const update = useUpdateBooking();
  const checkOut = useCheckOut();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const next = nextAction(booking, todayIn(config?.hotel.timezone ?? 'Africa/Lagos'));
  const who = `${booking.guestName} (${booking.reference})`;
  const error = update.error ?? checkOut.error;

  function send(patch: BookingUpdate) {
    update.mutate({ id: booking.id, patch }, { onSuccess: () => setDialog(null) });
  }
  function close() {
    setDialog(null);
    update.reset();
    checkOut.reset();
  }
  function runNext() {
    if (!next) return;
    if (next.kind === 'confirm') send({ status: 'confirmed' });
    else setDialog(next.kind);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {next && (
          <Button size="sm" onClick={runNext} disabled={update.isPending} aria-label={`${next.label}: ${who}`}>
            {next.label}
          </Button>
        )}
        {canMarkPaid(booking) && (
          <Button size="sm" variant="accent" onClick={() => setDialog('pay')} aria-label={`Mark paid: ${who}`}>
            Mark paid
          </Button>
        )}
        {canCancel(booking) && (
          <Button size="sm" variant="ghost" onClick={() => setDialog('cancel')} aria-label={`Cancel: ${who}`}>
            Cancel
          </Button>
        )}
      </div>
      {error && !dialog && (
        <Alert tone="error" className="max-w-xs py-2 text-xs">
          {error.message}
        </Alert>
      )}

      <CheckInDialog booking={booking} open={dialog === 'check-in'} onClose={close} />
      <Dialog
        open={dialog === 'check-out'}
        onClose={close}
        title={`Check out ${booking.guestName}?`}
        description={`${booking.reference} · ${booking.assignedRooms.length ? `Room ${booking.assignedRooms.map((r) => r.number).join(', ')}` : booking.roomName}. The rooms will be marked as needing cleaning.`}
      >
        {booking.paymentStatus !== 'paid' && (
          <Alert tone="error" className="mb-4">
            This stay is not paid yet ({formatMoney(booking.totalAmount, currency)}). Record the payment first unless it
            is settled another way.
          </Alert>
        )}
        {checkOut.error && (
          <Alert tone="error" className="mb-4">
            {checkOut.error.message}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>
            Not yet
          </Button>
          <Button loading={checkOut.isPending} onClick={() => checkOut.mutate(booking.id, { onSuccess: close })}>
            Check out
          </Button>
        </div>
      </Dialog>
      <MarkPaidDialog
        open={dialog === 'pay'}
        booking={booking}
        currency={currency}
        pending={update.isPending}
        error={dialog === 'pay' ? update.error?.message : undefined}
        onClose={close}
        onConfirm={(method) => send({ paymentStatus: 'paid', paymentMethod: method })}
      />
      <Dialog
        open={dialog === 'cancel'}
        onClose={close}
        title="Cancel this booking?"
        description={`${who}. The room will be released for other guests.`}
      >
        {update.error && dialog === 'cancel' && (
          <Alert tone="error" className="mb-4">
            {update.error.message}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>
            Keep booking
          </Button>
          <Button variant="danger" loading={update.isPending} onClick={() => send({ status: 'cancelled' })}>
            Cancel booking
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function MarkPaidDialog({
  open,
  booking,
  currency,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  booking: AdminBooking;
  currency: string;
  pending: boolean;
  error: string | undefined;
  onClose: () => void;
  onConfirm: (method: PaymentMethod) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const formId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Record payment"
      description={`${booking.guestName} · ${booking.reference} · ${formatMoney(booking.totalAmount, currency)}`}
    >
      <form
        id={formId}
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(method);
        }}
      >
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Payment method">
          {({ id }) => (
            <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAID_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" variant="accent" loading={pending}>
            Mark as paid
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
