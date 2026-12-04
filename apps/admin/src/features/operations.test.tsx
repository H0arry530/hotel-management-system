// Roles, check-in/out with room numbers, the room board, room setup, staff accounts, demo reset.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AdminRoomType } from '@grandhaven/shared';
import { adminBooking, room, siteConfig, staffMember } from '../test/fixtures';
import { createRecorder, renderAdmin } from '../test/helpers';
import { http, HttpResponse, server } from '../test/server';

const recorder = createRecorder();
beforeEach(() => recorder.reset());

const nav = () => screen.findByRole('navigation', { name: 'Staff' });

describe('roles', () => {
  it('shows a manager every section', async () => {
    renderAdmin('/');
    const links = within(await nav())
      .getAllByRole('link')
      .map((l) => l.textContent);
    expect(links).toEqual([
      'Dashboard',
      'Bookings',
      'New booking',
      expect.stringMatching(/^Room board/),
      'Inventory',
      'Sales',
      expect.stringMatching(/^Remittances/),
      'Finance',
      'Rooms & rates',
      'Staff',
      expect.stringMatching(/^Messages/),
    ]);
  });

  it('sends housekeeping straight to the room board, and nowhere else', async () => {
    const { router } = renderAdmin('/', 'housekeeping');
    expect(await screen.findByRole('heading', { name: 'Room board' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/rooms');
    const links = within(await nav())
      .getAllByRole('link')
      .map((l) => l.textContent);
    expect(links).toEqual([expect.stringMatching(/^Room board/)]);
    // The board's nav badge counts rooms to clean.
    expect(within(await nav()).getByRole('link', { name: 'Room board, 1 to clean' })).toBeInTheDocument();
  });

  it('tells staff when a page is not part of their role', async () => {
    renderAdmin('/staff', 'reception');
    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
  });
});

describe('check-in and check-out', () => {
  const who = 'Ada Lovelace (HB-ABCD2345)';

  it('checks a guest into a ready room of the booked type', async () => {
    server.use(
      http.get('/api/admin/bookings', () => HttpResponse.json({ bookings: [adminBooking()] })),
      http.post('/api/admin/bookings/1/check-in', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ booking: adminBooking({ status: 'checked_in' }) });
      }),
    );
    const { user } = renderAdmin('/bookings', 'reception');
    await user.click(await screen.findByRole('button', { name: `Check in: ${who}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Check in Ada Lovelace' });

    // 101 (clean) is suggested; dirty, occupied and other-type rooms can't be chosen.
    expect(await within(dialog).findByRole('checkbox', { name: 'Room 101' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Room 102, Needs cleaning' })).toBeDisabled();
    expect(within(dialog).getByRole('checkbox', { name: 'Room 103, occupied' })).toBeDisabled();
    expect(within(dialog).queryByRole('checkbox', { name: /Room 201/ })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('checkbox', { name: 'Room 104' }));
    expect(within(dialog).getByRole('checkbox', { name: 'Room 101' })).not.toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Check in' }));
    await waitFor(() => expect(recorder.sent['POST /api/admin/bookings/1/check-in']).toEqual([{ roomIds: [4] }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not offer check-in before the arrival day', async () => {
    server.use(
      http.get('/api/admin/bookings', () =>
        HttpResponse.json({ bookings: [adminBooking({ checkIn: '2099-01-01', checkOut: '2099-01-03' })] }),
      ),
    );
    renderAdmin('/bookings');
    expect(await screen.findByRole('button', { name: `Mark paid: ${who}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Check in: ${who}` })).not.toBeInTheDocument();
  });

  it('warns about an unpaid stay before checking out', async () => {
    server.use(
      http.get('/api/admin/bookings', () =>
        HttpResponse.json({
          bookings: [adminBooking({ status: 'checked_in', assignedRooms: [{ id: 1, number: '101' }] })],
        }),
      ),
      http.post('/api/admin/bookings/1/check-out', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ booking: adminBooking({ status: 'checked_out' }) });
      }),
    );
    const { user } = renderAdmin('/bookings');
    expect(await screen.findByText('Room 101')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Check out: ${who}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Check out Ada Lovelace?' });
    expect(within(dialog).getByText(/not paid yet/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Check out' }));
    await waitFor(() => expect(recorder.sent['POST /api/admin/bookings/1/check-out']).toEqual([{}]));
  });
});

describe('room board', () => {
  it('filters rooms and updates a room status with a note', async () => {
    server.use(
      http.patch('/api/admin/rooms/2/housekeeping', async ({ request }) => {
        await recorder.record('PATCH', request);
        return HttpResponse.json({ room: room({ id: 2, number: '102' }) });
      }),
    );
    const { user } = renderAdmin('/rooms', 'housekeeping');
    expect(await screen.findByRole('heading', { name: 'Floor 2' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Needs cleaning/ }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Floor 2' })).not.toBeInTheDocument());
    const card = screen.getByRole('button', { name: /^Room 102, Needs cleaning, vacant/ });
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Room 101,/ })).not.toBeInTheDocument());

    await user.click(card);
    const dialog = await screen.findByRole('dialog', { name: 'Room 102' });
    await user.click(within(dialog).getByRole('radio', { name: 'Inspected' }));
    await user.clear(within(dialog).getByLabelText(/Note/));
    await user.type(within(dialog).getByLabelText(/Note/), 'Ready by noon');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(recorder.sent['PATCH /api/admin/rooms/2/housekeeping']).toEqual([
        { status: 'inspected', note: 'Ready by noon' },
      ]),
    );
  });

  it('shows who is staying in a room', async () => {
    renderAdmin('/rooms', 'reception');
    expect(
      await screen.findByRole('button', { name: /^Room 103, Clean, occupied by Tunde Bakare/ }),
    ).toBeInTheDocument();
  });
});

describe('rooms & rates', () => {
  const garden: AdminRoomType = {
    id: 7,
    name: 'Garden Room',
    description: '',
    pricePerNight: 60_000,
    capacity: 2,
    totalRooms: 3,
    roomCount: 4,
    imageUrl: '',
    amenities: ['Patio'],
    active: true,
    availableTonight: 2,
  };

  beforeEach(() => {
    server.use(http.get('/api/admin/room-types', () => HttpResponse.json({ roomTypes: [garden] })));
  });

  it('validates and adds a room type', async () => {
    server.use(
      http.post('/api/admin/room-types', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ roomType: garden }, { status: 201 });
      }),
    );
    const { user } = renderAdmin('/setup');
    expect(await screen.findByText('of 4')).toBeInTheDocument(); // 3 for sale of 4 rooms
    await user.click(screen.getByRole('button', { name: 'Add room type' }));
    const dialog = await screen.findByRole('dialog', { name: 'New room type' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Name is required.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Name'), 'Loft');
    await user.type(within(dialog).getByLabelText('Price per night'), '50000');
    await user.type(within(dialog).getByLabelText('Amenities'), 'Balcony, Sea view,');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(recorder.sent['POST /api/admin/room-types']).toEqual([
      expect.objectContaining({
        name: 'Loft',
        pricePerNight: 50_000,
        amenities: ['Balcony', 'Sea view'],
        active: true,
      }),
    ]);
  });

  it('adds a room number, and shows why a change was refused', async () => {
    server.use(
      http.post('/api/admin/rooms', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ error: 'There is already a room G-1.' }, { status: 409 });
      }),
    );
    const { user } = renderAdmin('/setup');
    await user.click(await screen.findByRole('button', { name: 'Add room' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a room' });
    await user.type(within(dialog).getByLabelText('Room number'), 'g-1');
    await user.clear(within(dialog).getByLabelText('Floor'));
    await user.type(within(dialog).getByLabelText('Floor'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Add room' }));
    expect(await within(dialog).findByText('There is already a room G-1.')).toBeInTheDocument();
    expect(recorder.sent['POST /api/admin/rooms']).toEqual([{ number: 'G-1', roomTypeId: 7, floor: 0, active: true }]);
  });
});

describe('staff accounts', () => {
  beforeEach(() => {
    server.use(
      http.get('/api/admin/staff', () =>
        HttpResponse.json({
          staff: [staffMember('manager'), staffMember('reception'), staffMember('housekeeping', { active: false })],
        }),
      ),
    );
  });

  it('lists staff and adds a new member', async () => {
    server.use(
      http.post('/api/admin/staff', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ staff: staffMember('reception', { id: 9 }) }, { status: 201 });
      }),
    );
    const { user } = renderAdmin('/staff');
    expect(await screen.findByText('(you)')).toBeInTheDocument();
    expect(screen.getByText('Switched off')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add staff' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a staff member' });
    await user.type(within(dialog).getByLabelText('Full name'), 'Bisi Ade');
    await user.type(within(dialog).getByLabelText(/Email/), 'bisi@example.com');
    await user.selectOptions(within(dialog).getByLabelText('Role'), 'housekeeping');
    await user.type(within(dialog).getByLabelText('Password'), 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Add staff member' }));
    expect(await within(dialog).findByText('Password must be at least 8 characters.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Password'), '-but-longer');
    await user.click(within(dialog).getByRole('button', { name: 'Add staff member' }));
    await waitFor(() =>
      expect(recorder.sent['POST /api/admin/staff']).toEqual([
        { name: 'Bisi Ade', email: 'bisi@example.com', role: 'housekeeping', password: 'short-but-longer' },
      ]),
    );
  });

  it("changes a colleague's role, but not your own", async () => {
    server.use(
      http.patch('/api/admin/staff/2', async ({ request }) => {
        await recorder.record('PATCH', request);
        return HttpResponse.json({ staff: staffMember('manager', { id: 2 }) });
      }),
    );
    const { user } = renderAdmin('/staff');
    await user.click(await screen.findByRole('button', { name: 'Edit Morayo Adebayo' }));
    let dialog = await screen.findByRole('dialog', { name: 'Edit Morayo Adebayo' });
    expect(within(dialog).getByLabelText('Role')).toBeDisabled();
    // The form's own Close button (the dialog also has an × labelled Close).
    await user.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Edit Femi Okoro' }));
    dialog = await screen.findByRole('dialog', { name: 'Edit Femi Okoro' });
    await user.selectOptions(within(dialog).getByLabelText('Role'), 'manager');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(recorder.sent['PATCH /api/admin/staff/2']).toEqual([
        { name: 'Femi Okoro', role: 'manager', active: true },
      ]),
    );
  });
});

describe('demo reset', () => {
  it('lets a manager put the demo data back after confirming', async () => {
    let resets = 0;
    server.use(
      http.get('/api/config', () => HttpResponse.json({ ...siteConfig, demo: true, demoResetHours: 24 })),
      http.post('/api/admin/demo/reset', () => {
        resets += 1;
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user } = renderAdmin('/');
    expect(await screen.findByText(/Changes are shared with other visitors/)).toBeInTheDocument();
    const [button] = await screen.findAllByRole('button', { name: 'Reset demo data' });
    await user.click(button!);
    const dialog = await screen.findByRole('dialog', { name: 'Reset the demo data?' });
    expect(resets).toBe(0);
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(resets).toBe(1));
  });

  it('is not offered to other roles', async () => {
    server.use(http.get('/api/config', () => HttpResponse.json({ ...siteConfig, demo: true, demoResetHours: 24 })));
    renderAdmin('/', 'reception');
    expect(await screen.findByText(/Changes are shared/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset demo data' })).not.toBeInTheDocument();
  });
});
