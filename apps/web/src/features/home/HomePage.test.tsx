import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { booking } from '../../test/fixtures';
import { renderWithProviders } from '@grandhaven/shared/test/render';
import { http, HttpResponse, server } from '../../test/server';
import { HomePage } from './HomePage';

function renderHome(url = '/') {
  return renderWithProviders(null, {
    url,
    routes: [
      { path: '/', element: <HomePage /> },
      { path: '/booking', element: <p>Booking page</p> },
    ],
  });
}

const quote = http.get('/api/quote', () => HttpResponse.json({ nights: 2, available: 5, total: 90_000 }));

describe('HomePage', () => {
  it('shows rooms with live availability', async () => {
    renderHome('/?checkIn=2099-01-10&checkOut=2099-01-12&guests=2');
    expect(await screen.findByRole('heading', { name: 'Standard Room' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book Standard Room' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Executive Suite is sold out' })).toBeDisabled();
    expect(screen.getByText(/2 nights · 2 guests/)).toBeInTheDocument();
  });

  it('searches with the chosen dates and guests', async () => {
    const searches: string[] = [];
    server.use(
      http.get('/api/rooms', ({ request }) => {
        searches.push(new URL(request.url).search);
        return HttpResponse.json({ nights: 3, rooms: [] });
      }),
    );
    const { user, router } = renderHome('/?checkIn=2099-01-10&checkOut=2099-01-12');
    const form = await screen.findByRole('form', { name: 'Check availability' });
    await user.selectOptions(within(form).getByLabelText(/Guests/), '4');
    await user.click(within(form).getByRole('button', { name: /Search rooms/ }));
    await waitFor(() => expect(router.state.location.search).toContain('guests=4'));
    await waitFor(() => expect(searches.at(-1)).toContain('guests=4'));
    expect(await screen.findByText(/No rooms are listed yet/)).toBeInTheDocument();
  });

  it('books a room to pay at the hotel and opens the confirmation', async () => {
    let sent: Record<string, unknown> | undefined;
    server.use(
      quote,
      http.post('/api/bookings', async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ booking, paymentUrl: null }, { status: 201 });
      }),
    );
    const { user, router } = renderHome('/?checkIn=2099-01-10&checkOut=2099-01-12&guests=2');
    await user.click(await screen.findByRole('button', { name: 'Book Standard Room' }));

    const dialog = await screen.findByRole('dialog', { name: 'Standard Room' });
    expect(await within(dialog).findByText(/Available \(5 left\)/)).toBeInTheDocument();

    // Validation runs before anything is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Continue to payment' }));
    expect(await within(dialog).findByText('Please enter your full name.')).toBeInTheDocument();
    expect(sent).toBeUndefined();

    await user.type(within(dialog).getByLabelText('Full name'), 'Ada Lovelace');
    await user.type(within(dialog).getByLabelText('Email'), 'ada@example.com');
    await user.type(within(dialog).getByLabelText('Phone / WhatsApp'), '+234 803 000 0000');
    await user.click(within(dialog).getByText('Reserve now, pay at the hotel'));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reservation' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/booking'));
    expect(router.state.location.search).toBe('?ref=HB-ABCD2345&email=ada%40example.com&new=1');
    expect(sent).toMatchObject({
      roomTypeId: 1,
      checkIn: '2099-01-10',
      checkOut: '2099-01-12',
      guests: 2,
      rooms: 1,
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      paymentMethod: 'pay_at_hotel',
    });
    // Returning guests' details are remembered.
    expect(JSON.parse(window.localStorage.getItem('hb_guest') ?? '{}')).toMatchObject({ name: 'Ada Lovelace' });
  });

  it('shows the server error when the room was just taken', async () => {
    server.use(
      quote,
      http.post('/api/bookings', () =>
        HttpResponse.json({ error: 'Sorry, Standard Room is fully booked for those dates.' }, { status: 409 }),
      ),
    );
    window.localStorage.setItem(
      'hb_guest',
      JSON.stringify({ name: 'Ada', email: 'ada@example.com', phone: '08030000000' }),
    );
    const { user } = renderHome('/?checkIn=2099-01-10&checkOut=2099-01-12');
    await user.click(await screen.findByRole('button', { name: 'Book Standard Room' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Full name')).toHaveValue('Ada');
    await user.click(within(dialog).getByRole('button', { name: 'Continue to payment' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('fully booked');
  });
});
