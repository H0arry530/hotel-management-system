import { useId, useState } from 'react';
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '../../../shared/constants';
import type { BookingUpdate } from '../../../shared/schemas';
import type { AdminBooking } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Select } from '../../components/ui/Field';
import { formatMoney } from '../../lib/format';
import { useUpdateBooking } from './api';
import { canCancel, canMarkPaid, nextStatusAction } from './bookingRules';

const PAID_METHODS = ['cash', 'pos', 'transfer', 'paystack'] as const satisfies readonly PaymentMethod[];

type OpenDialog = 'pay' | 'cancel' | null;

/** Front-desk buttons for one booking: next status step, mark paid, cancel. */
export function BookingActions({ booking, currency = 'NGN' }: { booking: AdminBooking; currency?: string }) {
  const update = useUpdateBooking();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const next = nextStatusAction(booking);
  const who = `${booking.guestName} (${booking.reference})`;

  function send(patch: BookingUpdate) {
    update.mutate({ id: booking.id, patch }, { onSuccess: () => setDialog(null) });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {next && (
          <Button
            size="sm"
            onClick={() => send({ status: next.status })}
            disabled={update.isPending}
            aria-label={`${next.label}: ${who}`}
          >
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
      {update.error && !dialog && (
        <Alert tone="error" className="max-w-xs py-2 text-xs">
          {update.error.message}
        </Alert>
      )}

      <MarkPaidDialog
        open={dialog === 'pay'}
        booking={booking}
        currency={currency}
        pending={update.isPending}
        error={dialog === 'pay' ? update.error?.message : undefined}
        onClose={() => {
          setDialog(null);
          update.reset();
        }}
        onConfirm={(method) => send({ paymentStatus: 'paid', paymentMethod: method })}
      />
      <Dialog
        open={dialog === 'cancel'}
        onClose={() => {
          setDialog(null);
          update.reset();
        }}
        title="Cancel this booking?"
        description={`${who}. The room will be released for other guests.`}
      >
        {update.error && dialog === 'cancel' && (
          <Alert tone="error" className="mb-4">
            {update.error.message}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDialog(null)}>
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
