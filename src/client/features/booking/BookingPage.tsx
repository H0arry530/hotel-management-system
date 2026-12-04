import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { PublicBooking, SiteConfig } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { Eyebrow } from '../../components/ui/SectionHeading';
import { Spinner } from '../../components/ui/Spinner';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { api, ApiError } from '../../lib/api';
import { whatsappLink } from '../../lib/format';
import { BookingDetails } from './BookingDetails';
import { LookupForm } from './LookupForm';

const bookingKey = (ref: string, email: string) => ['booking', ref.toUpperCase(), email.toLowerCase()] as const;

/**
 * /booking
 *   ?reference=…           back from Paystack: check the payment, then show the booking
 *   ?reference=…&simulated  the payment simulator (development and demo only)
 *   ?ref=…&email=…[&new=1]  show a booking
 *   (nothing)               "find my booking" form
 */
export function BookingPage() {
  const config = useSiteConfig();
  const [params] = useSearchParams();
  const paymentRef = params.get('reference') ?? params.get('trxref');
  const ref = params.get('ref');
  const email = params.get('email');

  let content;
  if (!config) content = <Loading label="Loading" />;
  else if (paymentRef && params.get('simulated') === '1' && config.paymentSimulator) {
    content = <SimulatedCheckout paymentRef={paymentRef} config={config} />;
  } else if (paymentRef) content = <VerifyPayment paymentRef={paymentRef} config={config} />;
  else if (ref && email)
    content = <ShowBooking reference={ref} email={email} justBooked={params.get('new') === '1'} config={config} />;
  else content = <FindBooking />;

  return (
    <section className="mx-auto max-w-3xl px-4 pt-32 pb-24 sm:px-6">
      <title>{`My booking | ${config?.hotel.name ?? 'Hotel'}`}</title>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        {content}
      </motion.div>
    </section>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-muted">
      <Spinner className="size-8 text-brass-500" />
      <p role="status">{label}</p>
    </div>
  );
}

function FindBooking() {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-md">
      <Eyebrow>Manage your stay</Eyebrow>
      <h1 className="mt-4 text-5xl font-semibold">Find my booking</h1>
      <p className="mt-3 text-muted">Enter your booking reference and the email you booked with.</p>
      <div className="mt-8 rounded-3xl bg-white p-6 shadow-[0_12px_40px_-12px_rgba(18,22,28,0.18)] sm:p-8">
        <LookupForm
          pending={false}
          onLookup={({ reference, email }) =>
            void navigate(`/booking?${new URLSearchParams({ ref: reference, email })}`)
          }
        />
      </div>
    </div>
  );
}

function ShowBooking({
  reference,
  email,
  justBooked,
  config,
}: {
  reference: string;
  email: string;
  justBooked: boolean;
  config: SiteConfig;
}) {
  const { state } = useLocation() as { state: { justPaid?: boolean } | null };
  const booking = useQuery({
    queryKey: bookingKey(reference, email),
    queryFn: ({ signal }) => api.getBooking(reference, email, signal),
  });

  if (booking.isPending) return <Loading label="Finding your booking…" />;
  if (booking.isError) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-6">
        <Alert tone="error">{booking.error.message}</Alert>
        <Link to="/booking" className={buttonClass({ variant: 'outline', className: 'self-start' })}>
          Try another reference
        </Link>
      </div>
    );
  }
  return (
    <BookingDetails booking={booking.data.booking} config={config} justBooked={justBooked} justPaid={state?.justPaid} />
  );
}

/** Back from the payment page: ask the server to check the payment with Paystack. */
function VerifyPayment({ paymentRef, config }: { paymentRef: string; config: SiteConfig }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const verify = useQuery({
    queryKey: ['verify', paymentRef],
    queryFn: () => api.verifyPayment(paymentRef),
    retry: false,
    staleTime: Infinity,
  });

  // Once confirmed, switch to the booking's own address so a reload doesn't re-check the payment.
  useEffect(() => {
    if (!verify.data) return;
    const b: PublicBooking = verify.data.booking;
    queryClient.setQueryData(bookingKey(b.reference, b.guestEmail), verify.data);
    void navigate(`/booking?${new URLSearchParams({ ref: b.reference, email: b.guestEmail })}`, {
      replace: true,
      state: { justPaid: b.paymentStatus === 'paid' },
    });
  }, [verify.data, navigate, queryClient]);

  if (verify.isError) {
    const failedBooking = verify.error instanceof ApiError ? verify.error.body.booking : undefined;
    if (failedBooking) {
      return (
        <div className="flex flex-col gap-6">
          <Alert tone="error">{verify.error.message} You can try again below.</Alert>
          <BookingDetails booking={failedBooking} config={config} />
        </div>
      );
    }
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <Alert tone="error">{verify.error.message}</Alert>
        <p className="text-sm text-muted">
          If you were charged, please{' '}
          <a
            className="font-semibold text-ink underline"
            href={whatsappLink(
              config.hotel.whatsapp,
              `Hello, I paid but my booking did not confirm. Payment reference: ${paymentRef}`,
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            message us on WhatsApp
          </a>{' '}
          with reference <span className="font-mono font-semibold">{paymentRef}</span>.
        </p>
      </div>
    );
  }
  return <Loading label="Confirming your payment…" />;
}

/** Stands in for Paystack checkout in development and demo mode. */
function SimulatedCheckout({ paymentRef, config }: { paymentRef: string; config: SiteConfig }) {
  const [paid, setPaid] = useState(false);
  if (paid) return <VerifyPayment paymentRef={paymentRef} config={config} />;
  return (
    <div className="mx-auto max-w-md rounded-3xl bg-white p-8 text-center shadow-[0_12px_40px_-12px_rgba(18,22,28,0.18)]">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-brass-400/15 text-brass-600">
        <CreditCard aria-hidden className="size-7" />
      </span>
      <h1 className="mt-5 text-4xl font-semibold">Test checkout</h1>
      <p className="mt-3 text-sm text-muted">This stands in for the Paystack payment page. No real payment is taken.</p>
      <p className="mt-4 font-mono text-sm">{paymentRef}</p>
      <div className="mt-8 flex flex-col gap-3">
        <Button variant="accent" size="lg" onClick={() => setPaid(true)}>
          Simulate successful payment
        </Button>
        <Link to="/" className={buttonClass({ variant: 'ghost' })}>
          Cancel
        </Link>
      </div>
    </div>
  );
}
