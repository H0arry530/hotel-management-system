import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { booking, siteConfig } from '../../test/fixtures';
import { renderWithProviders } from '@grandhaven/shared/test/render';
import { http, HttpResponse, server } from '../../test/server';
import { BookingPage } from './BookingPage';

const renderPage = (url: string) => renderWithProviders(<BookingPage />, { path: '/booking', url });

describe('BookingPage', () => {
  it('finds a booking by reference and email', async () => {
    server.use(
      http.get('/api/bookings/:ref', ({ params, request }) =>
        params.ref === 'HB-ABCD2345' && new URL(request.url).searchParams.get('email') === 'ada@example.com'
          ? HttpResponse.json({ booking })
          : HttpResponse.json({ error: 'No booking found with that reference and email.' }, { status: 404 }),
      ),
    );
    const { user } = renderPage('/booking');
    await user.type(await screen.findByLabelText('Booking reference'), 'hb-abcd');
    await user.type(screen.getByLabelText('Email used to book'), 'ada@example.com');
    await user.click(screen.getByRole('button', { name: 'Find my booking' }));
    expect(await screen.findByText('Enter your booking reference, e.g. HB-7K3M9Q2X.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Booking reference'));
    await user.type(screen.getByLabelText('Booking reference'), 'hb-abcd2345');
    await user.click(screen.getByRole('button', { name: 'Find my booking' }));
    expect(await screen.findByRole('heading', { name: 'Your booking is confirmed' })).toBeInTheDocument();
    expect(screen.getByText('HB-ABCD2345')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Chat about this booking/ })).toHaveAttribute(
      'href',
      expect.stringContaining('HB-ABCD2345'),
    );
  });

  it('shows a friendly error for an unknown booking', async () => {
    server.use(
      http.get('/api/bookings/:ref', () =>
        HttpResponse.json({ error: 'No booking found with that reference and email.' }, { status: 404 }),
      ),
    );
    renderPage('/booking?ref=HB-ZZZZ2345&email=x@y.co');
    expect(await screen.findByRole('alert')).toHaveTextContent('No booking found');
    expect(screen.getByRole('link', { name: 'Try another reference' })).toBeInTheDocument();
  });

  it('confirms a payment on return from Paystack and switches to the booking address', async () => {
    const paid = { ...booking, paymentStatus: 'paid' as const, paymentMethod: 'paystack' as const };
    server.use(http.get('/api/payments/verify', () => HttpResponse.json({ booking: paid })));
    const { router } = renderPage('/booking?reference=HB-ABCD2345-a1b2c3');
    expect(await screen.findByRole('heading', { name: 'Payment received, booking confirmed!' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe('?ref=HB-ABCD2345&email=ada%40example.com'));
  });

  it('offers WhatsApp help when a payment cannot be confirmed', async () => {
    server.use(
      http.get('/api/payments/verify', () =>
        HttpResponse.json({ error: 'Payment reference not recognised.' }, { status: 404 }),
      ),
    );
    renderPage('/booking?reference=HB-NOPE');
    expect(await screen.findByRole('alert')).toHaveTextContent('Payment reference not recognised.');
    expect(screen.getByRole('link', { name: 'message us on WhatsApp' })).toHaveAttribute(
      'href',
      expect.stringContaining('HB-NOPE'),
    );
  });

  it('lets a guest retry paying for a pending booking', async () => {
    const pending = {
      ...booking,
      status: 'pending_payment' as const,
      paymentMethod: 'paystack' as const,
      holdExpiresAt: '2099-01-01T00:00:00Z',
    };
    let paidFor: unknown;
    server.use(
      http.get('/api/bookings/:ref', () => HttpResponse.json({ booking: pending })),
      http.post('/api/bookings/:ref/pay', async ({ request }) => {
        paidFor = await request.json();
        return HttpResponse.json({ paymentUrl: '/booking?reference=HB-ABCD2345-ffffff&simulated=1' });
      }),
    );
    const { user, router } = renderPage('/booking?ref=HB-ABCD2345&email=ada@example.com');
    expect(await screen.findByRole('heading', { name: 'Complete your payment' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Pay .* now/ }));
    await waitFor(() => expect(router.state.location.search).toContain('simulated=1'));
    expect(paidFor).toEqual({ email: 'ada@example.com' });
  });

  it('runs the simulated checkout in demo mode', async () => {
    server.use(
      http.get('/api/config', () => HttpResponse.json({ ...siteConfig, paymentSimulator: true, demo: true })),
      http.get('/api/payments/verify', () => HttpResponse.json({ booking: { ...booking, paymentStatus: 'paid' } })),
    );
    const { user } = renderPage('/booking?reference=HB-ABCD2345-a1b2c3&simulated=1');
    await user.click(await screen.findByRole('button', { name: 'Simulate successful payment' }));
    expect(await screen.findByRole('heading', { name: 'Payment received, booking confirmed!' })).toBeInTheDocument();
  });
});
