// Stock, sales, remittances and finance pages, and where each new role lands.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayIn, type FinancePeriod } from '@grandhaven/shared';
import { financeReport, inventory, inventoryItem, remittance, sale } from '../test/fixtures';
import { createRecorder, renderAdmin } from '../test/helpers';
import { http, HttpResponse, server } from '../test/server';

const recorder = createRecorder();
let queries: Record<string, string[]>;

beforeEach(() => {
  recorder.reset();
  queries = {};
  const seen = (path: string, request: Request) => (queries[path] ??= []).push(new URL(request.url).search);
  server.use(
    http.get('/api/admin/inventory', () => HttpResponse.json(inventory)),
    http.get('/api/admin/inventory/movements', () => HttpResponse.json({ movements: [] })),
    http.get('/api/admin/sales', ({ request }) => {
      seen('sales', request);
      return HttpResponse.json({ sales: [sale()] });
    }),
    http.get('/api/admin/remittances', ({ request }) => {
      seen('remittances', request);
      return HttpResponse.json({ remittances: [remittance()] });
    }),
    http.get('/api/admin/finance', ({ request }) => {
      seen('finance', request);
      const period = (new URL(request.url).searchParams.get('period') ?? 'day') as FinancePeriod;
      return HttpResponse.json(financeReport(period));
    }),
  );
});

const rows = () => screen.getAllByRole('row').slice(1);

describe('inventory', () => {
  it('deletes a product added by mistake, after confirming', async () => {
    const mistake = inventoryItem({ id: 9, name: 'Typo Lagr', purchased: 0, issued: 0, sold: 0, adjusted: 0 });
    let deleted = 0;
    server.use(
      http.get('/api/admin/inventory', () => HttpResponse.json({ ...inventory, items: [...inventory.items, mistake] })),
      http.delete('/api/admin/inventory/items/9', () => {
        deleted += 1;
        return HttpResponse.json({ ok: true });
      }),
    );
    const { user } = renderAdmin('/inventory', 'storekeeper');
    await user.click(await screen.findByRole('button', { name: 'Delete: Typo Lagr' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Typo Lagr?' });
    expect(deleted).toBe(0);
    await user.click(within(dialog).getByRole('button', { name: 'Delete product' }));
    await waitFor(() => expect(deleted).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('offers to switch off a product with stock history instead of deleting it', async () => {
    const sent: unknown[] = [];
    server.use(
      http.put('/api/admin/inventory/items/1', async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ item: inventoryItem({ active: false }) });
      }),
    );
    const { user } = renderAdmin('/inventory', 'manager');
    await user.click(await screen.findByRole('button', { name: 'Delete: Star Lager' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Star Lager?' });
    expect(within(dialog).getByText(/has stock history/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Delete product' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Switch it off' }));
    await waitFor(() => expect(sent).toEqual([expect.objectContaining({ name: 'Star Lager', active: false })]));
  });

  it('filters by status, search and category, read-only for auditors', async () => {
    const { user } = renderAdmin('/inventory', 'auditor');
    const figures = await screen.findByRole('list', { name: 'Stock figures' });
    expect(screen.queryByRole('button', { name: /^Delete:/ })).not.toBeInTheDocument();
    expect(within(figures).getByText('Finished').nextSibling).toHaveTextContent('1');
    expect(rows()).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: /^Running low/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Rice (50kg bag)');
    await user.click(screen.getByRole('button', { name: /^Finished/ }));
    expect(rows()[0]).toHaveTextContent('Red Wine');

    await user.click(screen.getByRole('button', { name: /^All products/ }));
    await user.type(screen.getByRole('searchbox', { name: 'Search products' }), 'lager');
    expect(rows()).toHaveLength(1);
    await user.clear(screen.getByRole('searchbox', { name: 'Search products' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Kitchen');
    expect(rows()).toHaveLength(1);

    expect(screen.queryByRole('button', { name: /^Buy in:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Issue:/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add product' })).not.toBeInTheDocument();
  });

  it('lets a purchaser buy stock in, at the usual cost unless changed', async () => {
    server.use(
      http.post('/api/admin/inventory/purchases', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ movement: {} }, { status: 201 });
      }),
    );
    const { user } = renderAdmin('/inventory', 'purchaser');
    await user.click(await screen.findByRole('button', { name: 'Buy in: Star Lager' }));
    expect(screen.queryByRole('button', { name: /^Issue:/ })).not.toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Buy in Star Lager' });
    expect(within(dialog).getByLabelText('Cost per bottle')).toHaveValue(600);
    await user.type(within(dialog).getByLabelText('Quantity (bottles)'), '24');
    await user.type(within(dialog).getByLabelText('Supplier'), 'Nigerian Breweries');
    expect(within(dialog).getByText(/14,400/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() =>
      expect(recorder.sent['POST /api/admin/inventory/purchases']).toEqual([
        { quantity: 24, unitCost: 600, supplier: 'Nigerian Breweries', note: '', itemId: 1 },
      ]),
    );
  });

  it('lets a storekeeper issue no more than the store holds', async () => {
    server.use(
      http.post('/api/admin/inventory/issues', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ movement: {} }, { status: 201 });
      }),
    );
    const { user } = renderAdmin('/inventory', 'storekeeper');
    expect(screen.queryByRole('button', { name: /^Buy in:/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Issue: Star Lager' }));
    const dialog = await screen.findByRole('dialog', { name: 'Issue Star Lager' });
    await user.type(within(dialog).getByLabelText('Quantity (bottles)'), '50');
    expect(within(dialog).getByText('Only 48 in the store.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Issue stock' })).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Quantity (bottles)'));
    await user.type(within(dialog).getByLabelText('Quantity (bottles)'), '12');
    await user.selectOptions(within(dialog).getByLabelText('Issue to'), 'restaurant');
    await user.click(within(dialog).getByRole('button', { name: 'Issue stock' }));
    await waitFor(() =>
      expect(recorder.sent['POST /api/admin/inventory/issues']).toEqual([
        { quantity: 12, to: 'restaurant', note: '', itemId: 1 },
      ]),
    );
  });
});

describe('sales', () => {
  beforeEach(() => {
    server.use(
      http.post('/api/admin/sales', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ sale: sale() }, { status: 201 });
      }),
    );
  });

  it('keeps bar staff to the bar, and records stock and non-stock sales', async () => {
    const { user } = renderAdmin('/sales', 'bar');
    expect(await screen.findByText('Star Lager', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Department' })).not.toBeInTheDocument();
    expect(queries.sales?.[0]).toContain('department=bar');

    const product = screen.getByLabelText('Product');
    await waitFor(() => expect(within(product).getByRole('option', { name: 'Star Lager (12 left)' })).toBeEnabled());
    await user.selectOptions(product, 'Star Lager (12 left)');
    expect(screen.getByLabelText('Price each')).toHaveValue(1200);
    await user.clear(screen.getByLabelText('Quantity'));
    await user.type(screen.getByLabelText('Quantity'), '3');
    await user.click(screen.getByRole('button', { name: 'Record sale' }));
    await waitFor(() =>
      expect(recorder.sent['POST /api/admin/sales']).toEqual([
        { department: 'bar', itemId: 1, description: '', quantity: 3, unitPrice: 1200 },
      ]),
    );

    await waitFor(() => expect(screen.getByLabelText('Product')).toHaveValue(''));
    await user.click(screen.getByRole('button', { name: 'Record sale' }));
    expect(await screen.findByText('Choose a product, or describe what was sold.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('What was sold'), 'Pepper soup');
    await user.type(screen.getByLabelText('Price each'), '2500');
    await user.click(screen.getByRole('button', { name: 'Record sale' }));
    await waitFor(() =>
      expect(recorder.sent['POST /api/admin/sales']?.[1]).toEqual({
        department: 'bar',
        description: 'Pepper soup',
        quantity: 1,
        unitPrice: 2500,
      }),
    );
  });
});

describe('remittances', () => {
  it('lets reception hand in takings for its own department', async () => {
    server.use(
      http.post('/api/admin/remittances', async ({ request }) => {
        await recorder.record('POST', request);
        return HttpResponse.json({ remittance: remittance({ department: 'reception' }) }, { status: 201 });
      }),
    );
    const { user } = renderAdmin('/remittances', 'reception');
    await screen.findByRole('heading', { name: 'Hand in takings' });
    expect(screen.queryByRole('combobox', { name: 'Department' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Confirm:/ })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Amount'), '150000');
    await user.selectOptions(screen.getByLabelText('Paid in by'), 'pos');
    await user.click(screen.getByRole('button', { name: 'Hand in' }));
    await waitFor(() =>
      expect(recorder.sent['POST /api/admin/remittances']).toEqual([
        {
          department: 'reception',
          businessDate: todayIn('Africa/Lagos'),
          amount: 150000,
          method: 'pos',
          note: '',
        },
      ]),
    );
  });

  it('lets the person who handed it in correct it, showing the edit to everyone', async () => {
    server.use(
      http.get('/api/admin/remittances', () =>
        HttpResponse.json({
          remittances: [
            remittance(),
            remittance({ id: 2, amount: 40_000, submittedById: 99, submittedBy: 'Someone Else' }),
            remittance({ id: 3, amount: 50_000, status: 'confirmed' }),
          ],
        }),
      ),
      http.put('/api/admin/remittances/1', async ({ request }) => {
        await recorder.record('PUT', request);
        return HttpResponse.json({ remittance: remittance() });
      }),
    );
    const { user } = renderAdmin('/remittances', 'bar');
    const edits = await screen.findAllByRole('button', { name: /^Edit: Bar/ });
    // Only their own, and not once confirmed.
    expect(edits).toHaveLength(1);
    await user.click(edits[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Edit remittance' });
    await user.clear(within(dialog).getByLabelText('Amount'));
    await user.type(within(dialog).getByLabelText('Amount'), '90000');
    await user.type(within(dialog).getByLabelText('Note'), 'Miscounted');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(recorder.sent['PUT /api/admin/remittances/1']).toEqual([
        expect.objectContaining({ amount: 90_000, note: 'Miscounted', method: 'cash' }),
      ]),
    );
  });

  it('shows who corrected a remittance and what was first handed in', async () => {
    server.use(
      http.get('/api/admin/remittances', () =>
        HttpResponse.json({
          remittances: [
            remittance({ editedBy: 'Tayo Lawal', editedAt: '2030-01-10T21:00:00.000Z', originalAmount: 80_000 }),
          ],
        }),
      ),
    );
    renderAdmin('/remittances', 'auditor');
    expect(await screen.findByText(/Edited by Tayo Lawal .* first handed in as ₦80,000/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit:/ })).not.toBeInTheDocument();
  });

  it('lets an auditor confirm, or query with a reason', async () => {
    server.use(
      http.patch('/api/admin/remittances/1', async ({ request }) => {
        await recorder.record('PATCH', request);
        return HttpResponse.json({ remittance: remittance() });
      }),
    );
    const { user } = renderAdmin('/remittances', 'auditor');
    const confirm = await screen.findByRole('button', { name: /^Confirm: Bar/ });
    expect(screen.queryByRole('heading', { name: 'Hand in takings' })).not.toBeInTheDocument();
    expect(queries.remittances?.[0]).toContain('status=pending');

    await user.click(confirm);
    await waitFor(() => expect(recorder.sent['PATCH /api/admin/remittances/1']).toEqual([{ status: 'confirmed' }]));

    await user.click(screen.getByRole('button', { name: /^Query: Bar/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Query this remittance' });
    await user.click(within(dialog).getByRole('button', { name: 'Query remittance' }));
    expect(within(dialog).getByText(/Say what is wrong/)).toBeInTheDocument();
    expect(recorder.sent['PATCH /api/admin/remittances/1']).toHaveLength(1);
    await user.type(within(dialog).getByLabelText('What is wrong?'), 'Short by 5,000');
    await user.click(within(dialog).getByRole('button', { name: 'Query remittance' }));
    await waitFor(() =>
      expect(recorder.sent['PATCH /api/admin/remittances/1']?.[1]).toEqual({
        status: 'disputed',
        reviewNote: 'Short by 5,000',
      }),
    );
  });
});

describe('finance', () => {
  it('summarises what is short and switches periods', async () => {
    const { user } = renderAdmin('/finance', 'auditor');
    expect(await screen.findByText('₦15,000 is short.')).toBeInTheDocument();
    expect(queries.finance?.[0]).toContain('period=day');
    const table = screen.getAllByRole('table').at(-1)!;
    expect(within(table).getAllByText('₦15,000 short').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Weekly' }));
    await waitFor(() => expect(queries.finance?.at(-1)).toContain('period=week'));
    expect(await screen.findByRole('rowheader', { name: 'Week 3' })).toBeInTheDocument();
  });

  it("treats today's gap as still to hand in, and shows queried money", async () => {
    const report = financeReport('day');
    const today = report.buckets.at(-1)!;
    today.open = true;
    today.disputed = 5_000;
    today.departments.bar = { ...today.departments.bar, disputed: 5_000, variance: -10_000 };
    today.variance = -10_000;
    report.totals = { ...report.totals, variance: 0, disputed: 5_000 };
    report.stillToHandIn = 10_000;
    server.use(http.get('/api/admin/finance', () => HttpResponse.json(report)));
    renderAdmin('/finance', 'auditor');
    expect(await screen.findByText('Nothing is short.')).toBeInTheDocument();
    expect(screen.getByText(/₦10,000 of today's takings is still to be handed in/)).toBeInTheDocument();
    const table = screen.getAllByRole('table').at(-1)!;
    expect(within(table).getAllByText('₦10,000 still to hand in').length).toBeGreaterThan(0);
    expect(within(table).queryByText('₦10,000 short')).not.toBeInTheDocument();
    expect(within(table).getAllByText(/₦5,000 queried/).length).toBeGreaterThan(0);
  });
});

describe('where each role starts', () => {
  it.each([
    ['storekeeper', '/inventory'],
    ['purchaser', '/inventory'],
    ['bar', '/sales'],
    ['restaurant', '/sales'],
  ] as const)('sends %s to %s', async (role, path) => {
    const { router } = renderAdmin('/', role);
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  });

  it('shows an auditor the money and stock figures, but not guest messages', async () => {
    renderAdmin('/', 'auditor');
    const figures = await screen.findByRole('list', { name: 'Key figures' });
    expect(within(figures).getByRole('link', { name: /Running low/ })).toHaveAttribute('href', '/inventory');
    expect(within(figures).getByRole('link', { name: /Awaiting check/ })).toHaveAttribute('href', '/remittances');
    expect(within(figures).queryByText('Unread messages')).not.toBeInTheDocument();
    // Read-only: no front-desk buttons on the arrivals list.
    expect(screen.queryByRole('button', { name: /^Check in:/ })).not.toBeInTheDocument();
  });
});
