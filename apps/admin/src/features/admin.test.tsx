// The staff app's main pages: login, dashboard, bookings, walk-ins and messages.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ContactMessage } from '@grandhaven/shared';
import { adminBooking, siteConfig } from '../test/fixtures';
import { createRecorder, renderAdmin } from '../test/helpers';
import { http, HttpResponse, server } from '../test/server';

const recorder = createRecorder();
const record = (method: string, request: Request) => recorder.record(method, request);
beforeEach(() => recorder.reset());

describe('login', () => {
  it('shows the login screen until logged in, then the dashboard', async () => {
    let loggedIn = false;
    server.use(
      http.get('/api/admin/me', () =>
        HttpResponse.json({ staff: loggedIn ? { id: 1, name: 'M', email: 'm@x.co', role: 'manager' } : null }),
      ),
      http.post('/api/admin/login', async ({ request }) => {
        const body = (await request.json()) as { password: string };
        if (body.password !== 'secret')
          return HttpResponse.json({ error: 'Incorrect email or password.' }, { status: 401 });
        loggedIn = true;
        return HttpResponse.json({ staff: { id: 1, name: 'M', email: 'm@x.co', role: 'manager' } });
      }),
    );
    const { user } = renderAdmin('/', 'as set');
    expect(await screen.findByRole('heading', { name: 'Staff login' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Please enter your email.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'admin@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Incorrect email or password.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('offers one-click demo logins for each role', async () => {
    const sent: unknown[] = [];
    server.use(
      http.get('/api/config', () =>
        HttpResponse.json({
          ...siteConfig,
          demo: true,
          demoResetHours: 24,
          demoAccounts: [
            { role: 'manager', name: 'Morayo', email: 'demo@example.com', password: 'demo1234' },
            { role: 'housekeeping', name: 'Grace', email: 'housekeeping@example.com', password: 'demo1234' },
          ],
        }),
      ),
      http.post('/api/admin/login', async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ error: 'Stop here.' }, { status: 401 });
      }),
    );
    const { user } = renderAdmin('/', null);
    await user.click(await screen.findByRole('button', { name: /^Housekeeping/ }));
    await waitFor(() => expect(sent).toEqual([{ email: 'housekeeping@example.com', password: 'demo1234' }]));
    expect(screen.getByText(/password/i, { selector: 'p' })).toHaveTextContent('demo1234');
  });

  it('returns to the login screen when the session expires', async () => {
    let loggedIn = true;
    server.use(
      http.get('/api/admin/me', () =>
        HttpResponse.json({ staff: loggedIn ? { id: 1, name: 'M', email: 'm@x.co', role: 'manager' } : null }),
      ),
      http.get('/api/admin/stats', () => {
        loggedIn = false;
        return HttpResponse.json({ error: 'Please log in.' }, { status: 401 });
      }),
    );
    renderAdmin('/', 'as set');
    expect(await screen.findByRole('heading', { name: 'Staff login' })).toBeInTheDocument();
  });
});

describe('dashboard', () => {
  it('shows the key figures, the forecast and links to filtered bookings', async () => {
    renderAdmin();
    const figures = await screen.findByRole('list', { name: 'Key figures' });
    expect(within(figures).getByText('25%')).toBeInTheDocument();
    expect(within(figures).getByText(/1,200,000/)).toBeInTheDocument();
    expect(within(figures).getByRole('link', { name: /Arrivals today/ })).toHaveAttribute(
      'href',
      '/bookings?view=arrivals',
    );
    expect(screen.getByRole('img', { name: /Occupancy over the next 14 nights/ })).toBeInTheDocument();
    expect(screen.getByText('No arrivals expected today.')).toBeInTheDocument();
    // Unread count in the nav
    expect(screen.getByRole('link', { name: 'Messages, 2 unread' })).toBeInTheDocument();
  });
});

describe('bookings', () => {
  beforeEach(() => {
    server.use(
      http.get('/api/admin/bookings', () => HttpResponse.json({ bookings: [adminBooking()] })),
      http.patch('/api/admin/bookings/1', async ({ request }) => {
        await record('PATCH', request);
        return HttpResponse.json({ booking: adminBooking() });
      }),
    );
  });

  const who = 'Ada Lovelace (HB-ABCD2345)';

  it('records a payment with the chosen method', async () => {
    const { user } = renderAdmin('/bookings');
    await user.click(await screen.findByRole('button', { name: `Mark paid: ${who}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Record payment' });
    await user.selectOptions(within(dialog).getByLabelText('Payment method'), 'pos');
    await user.click(within(dialog).getByRole('button', { name: 'Mark as paid' }));
    await waitFor(() =>
      expect(recorder.sent['PATCH /api/admin/bookings/1']).toEqual([{ paymentStatus: 'paid', paymentMethod: 'pos' }]),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('cancels only after confirming', async () => {
    const { user } = renderAdmin('/bookings');
    await user.click(await screen.findByRole('button', { name: `Cancel: ${who}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this booking?' });
    expect(recorder.sent['PATCH /api/admin/bookings/1']).toBeUndefined();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(recorder.sent['PATCH /api/admin/bookings/1']).toEqual([{ status: 'cancelled' }]));
  });

  it('shows the server error when an action is refused', async () => {
    server.use(
      http.get('/api/admin/bookings', () => HttpResponse.json({ bookings: [adminBooking({ status: 'cancelled' })] })),
      http.patch('/api/admin/bookings/1', () =>
        HttpResponse.json({ error: 'Not enough rooms free for these dates to restore this booking.' }, { status: 409 }),
      ),
    );
    const { user } = renderAdmin('/bookings');
    await user.click(await screen.findByRole('button', { name: `Restore: ${who}` }));
    expect(
      await screen.findByText('Not enough rooms free for these dates to restore this booking.'),
    ).toBeInTheDocument();
  });

  it('filters by view through the URL', async () => {
    const queries: string[] = [];
    server.use(
      http.get('/api/admin/bookings', ({ request }) => {
        queries.push(new URL(request.url).search);
        return HttpResponse.json({ bookings: [] });
      }),
    );
    const { user, router } = renderAdmin('/bookings?view=arrivals');
    expect(await screen.findByText('No bookings found.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Show' })).toHaveValue('arrivals');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'confirmed');
    await waitFor(() => expect(router.state.location.search).toContain('status=confirmed'));
    await waitFor(() => expect(queries.at(-1)).toContain('status=confirmed'));
    expect(queries.at(-1)).toContain('view=arrivals');
  });

  it('flags paid bookings that could not be confirmed', async () => {
    server.use(
      http.get('/api/admin/bookings', () =>
        HttpResponse.json({
          bookings: [
            adminBooking({ status: 'expired', paymentStatus: 'paid', adminNotes: 'PAID BUT NOT CONFIRMED: refund.' }),
          ],
        }),
      ),
    );
    renderAdmin('/bookings');
    expect(await screen.findByText('PAID BUT NOT CONFIRMED: refund.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Restore: ${who}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark paid/ })).not.toBeInTheDocument();
  });
});

describe('new booking', () => {
  it('validates, then creates a walk-in booking', async () => {
    server.use(
      http.get('/api/admin/availability', () =>
        HttpResponse.json({
          roomTypes: [{ id: 1, name: 'Standard Room', pricePerNight: 45_000, capacity: 2, available: 3 }],
        }),
      ),
      http.post('/api/admin/bookings', async ({ request }) => {
        await record('POST', request);
        return HttpResponse.json(
          { booking: adminBooking({ reference: 'HB-NEWW2345', guestName: 'Walk In' }) },
          { status: 201 },
        );
      }),
    );
    const { user } = renderAdmin('/bookings/new');
    await user.click(await screen.findByRole('button', { name: 'Create booking' }));
    expect(await screen.findByText('Please enter your full name.')).toBeInTheDocument();
    expect(screen.getByText('Please choose a room.')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole('option', { name: /Standard Room/ })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Room type'), '1');
    expect(screen.getByText(/45,000/, { selector: 'b' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Guest name'), 'Walk In');
    await user.type(screen.getByLabelText('Phone / WhatsApp'), '08031234567');
    await user.type(screen.getByLabelText('Email'), 'walk.in@example.com');
    await user.selectOptions(screen.getByLabelText('Payment'), 'pos');
    await user.click(screen.getByRole('button', { name: 'Create booking' }));

    expect(await screen.findByText(/HB-NEWW2345/)).toBeInTheDocument();
    expect(recorder.sent['POST /api/admin/bookings']).toEqual([
      expect.objectContaining({
        roomTypeId: 1,
        name: 'Walk In',
        email: 'walk.in@example.com',
        paymentMethod: 'pos',
        rooms: 1,
        guests: 1,
      }),
    ]);
    await waitFor(() => expect(screen.getByLabelText('Guest name')).toHaveValue(''));
  });
});

describe('messages', () => {
  it('marks a message as read', async () => {
    const message: ContactMessage = {
      id: 3,
      name: 'Bola',
      email: 'bola@example.com',
      phone: '08035550201',
      message: 'Do you have a conference room?',
      isRead: false,
      createdAt: '2030-01-09T09:30:00.000Z',
    };
    server.use(
      http.get('/api/admin/messages', () => HttpResponse.json({ messages: [message] })),
      http.patch('/api/admin/messages/3', async ({ request }) => {
        await record('PATCH', request);
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user } = renderAdmin('/messages');
    expect(await screen.findByRole('article', { name: 'Message from Bola (unread)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '08035550201' })).toHaveAttribute('href', 'https://wa.me/2348035550201');
    await user.click(screen.getByRole('button', { name: 'Mark read: message from Bola' }));
    await waitFor(() => expect(recorder.sent['PATCH /api/admin/messages/3']).toEqual([{ isRead: true }]));
  });
});
