// Stock, sales, remittances and the finance report.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { addDays } from '@grandhaven/shared';
import { loadConfig } from './config.js';
import { appFor, createHarness } from './test/harness.js';

type Harness = Awaited<ReturnType<typeof createHarness>>;
type Agent = Awaited<ReturnType<Harness['admin']>>;

const beer = {
  name: 'Star Lager',
  category: 'Beer',
  unit: 'bottle',
  reorderLevel: 10,
  costPrice: 600,
  salePrice: 1200,
};

async function addItem(agent: Agent, item: Record<string, unknown> = beer): Promise<number> {
  const { body } = await agent.post('/api/admin/inventory/items').send(item).expect(201);
  return body.item.id as number;
}

const itemOf = async (agent: Agent, id: number) =>
  (await agent.get('/api/admin/inventory').expect(200)).body.items.find((i: { id: number }) => i.id === id);

describe('stock', () => {
  it('follows units from purchase to issue to sale, with every step in the history', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const id = await addItem(manager);
    expect(await itemOf(manager, id)).toMatchObject({
      total: 0,
      status: 'out',
      onHand: { store: 0, bar: 0, restaurant: 0 },
    });

    const purchaser = await h.staff('purchaser');
    await purchaser
      .post('/api/admin/inventory/purchases')
      .send({ itemId: id, quantity: 48, unitCost: 650, supplier: 'Lagos Beverages' })
      .expect(201);
    const store = await h.staff('storekeeper');
    await store.post('/api/admin/inventory/issues').send({ itemId: id, quantity: 24, to: 'bar' }).expect(201);
    const bar = await h.staff('bar');
    const { body: sale } = await bar
      .post('/api/admin/sales')
      .send({ department: 'bar', itemId: id, quantity: 5, unitPrice: 1200 })
      .expect(201);
    expect(sale.sale).toMatchObject({ description: 'Star Lager', total: 6000, recordedBy: 'Test Bar' });
    await store
      .post('/api/admin/inventory/adjustments')
      .send({ itemId: id, location: 'bar', quantity: -2, reason: '2 bottles broken' })
      .expect(201);

    expect(await itemOf(manager, id)).toMatchObject({
      onHand: { store: 24, bar: 17, restaurant: 0 },
      total: 41,
      purchased: 48,
      issued: 24,
      sold: 5,
      adjusted: -2,
      status: 'ok',
      costPrice: 650, // the latest purchase price
      stockValue: 41 * 650,
    });
    const { body: history } = await manager.get('/api/admin/inventory/movements').query({ itemId: id }).expect(200);
    expect(history.movements.map((m: { kind: string; createdBy: string }) => [m.kind, m.createdBy])).toEqual([
      ['adjustment', 'Test Storekeeper'],
      ['sale', 'Test Bar'],
      ['issue', 'Test Storekeeper'],
      ['purchase', 'Test Purchaser'],
    ]);
  });

  it('never lets stock go below zero', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const id = await addItem(manager);
    await manager.post('/api/admin/inventory/purchases').send({ itemId: id, quantity: 3, unitCost: 600 }).expect(201);
    const issue = await manager
      .post('/api/admin/inventory/issues')
      .send({ itemId: id, quantity: 4, to: 'bar' })
      .expect(409);
    expect(issue.body.error).toBe('Only 3 bottles of Star Lager in the store.');
    await manager.post('/api/admin/inventory/issues').send({ itemId: id, quantity: 1, to: 'bar' }).expect(201);
    await manager
      .post('/api/admin/sales')
      .send({ department: 'bar', itemId: id, quantity: 2, unitPrice: 1200 })
      .expect(409);
    await manager
      .post('/api/admin/inventory/adjustments')
      .send({ itemId: id, location: 'restaurant', quantity: -1, reason: 'Broken' })
      .expect(409);
  });

  it('summarises what is left, finished and running low', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const plenty = await addItem(manager);
    const low = await addItem(manager, { ...beer, name: 'Guinness', reorderLevel: 10 });
    await addItem(manager, { ...beer, name: 'Hennessy' }); // never bought: finished
    await manager
      .post('/api/admin/inventory/purchases')
      .send({ itemId: plenty, quantity: 40, unitCost: 600 })
      .expect(201);
    await manager.post('/api/admin/inventory/purchases').send({ itemId: low, quantity: 6, unitCost: 700 }).expect(201);
    const { body } = await manager.get('/api/admin/inventory').expect(200);
    expect(body.summary).toMatchObject({
      totalItems: 3,
      unitsOnHand: 46,
      unitsPurchased: 46,
      outOfStock: 1,
      lowStock: 1,
      stockValue: 40 * 600 + 6 * 700,
      purchasesThisMonth: 40 * 600 + 6 * 700,
    });
    expect(body.items.map((i: { name: string; status: string }) => [i.name, i.status])).toEqual([
      ['Guinness', 'low'],
      ['Hennessy', 'out'],
      ['Star Lager', 'ok'],
    ]);
  });

  it('keeps product names unique and validates them', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    await addItem(manager);
    await manager
      .post('/api/admin/inventory/items')
      .send({ ...beer, name: 'star lager' })
      .expect(409);
    await manager
      .post('/api/admin/inventory/items')
      .send({ ...beer, unit: '' })
      .expect(400);
  });

  it('deletes a product added by mistake, but never one with stock history', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const mistake = await addItem(manager, { ...beer, name: 'Typo Lagr' });
    const used = await addItem(manager);
    await manager.post('/api/admin/inventory/purchases').send({ itemId: used, quantity: 1, unitCost: 600 }).expect(201);

    await (await h.staff('auditor')).delete(`/api/admin/inventory/items/${mistake}`).expect(403);
    await (await h.staff('storekeeper')).delete(`/api/admin/inventory/items/${mistake}`).expect(200);
    const refused = await manager.delete(`/api/admin/inventory/items/${used}`).expect(409);
    expect(refused.body.error).toMatch(/has stock history.*Switch it off/);
    await manager.delete(`/api/admin/inventory/items/${mistake}`).expect(404);

    const names = (await manager.get('/api/admin/inventory').expect(200)).body.items.map(
      (i: { name: string }) => i.name,
    );
    expect(names).toEqual(['Star Lager']);
  });

  it('lets each role do only its part', async () => {
    const h = await createHarness();
    const id = await addItem(await h.admin());
    const purchase = { itemId: id, quantity: 1, unitCost: 600 };
    await (await h.staff('auditor')).get('/api/admin/inventory').expect(200);
    await (await h.staff('auditor')).post('/api/admin/inventory/purchases').send(purchase).expect(403);
    await (await h.staff('storekeeper')).post('/api/admin/inventory/purchases').send(purchase).expect(403);
    await (
      await h.staff('purchaser')
    )
      .post('/api/admin/inventory/issues')
      .send({ itemId: id, quantity: 1, to: 'bar' })
      .expect(403);
    await (await h.staff('reception')).get('/api/admin/inventory').expect(403);
    await (await h.staff('housekeeping')).get('/api/admin/inventory').expect(403);
  });
});

describe('sales', () => {
  it('records meals without stock, and keeps bar and restaurant staff to their own department', async () => {
    const h = await createHarness();
    const restaurant = await h.staff('restaurant');
    const { body } = await restaurant
      .post('/api/admin/sales')
      .send({ department: 'restaurant', description: 'Jollof rice and chicken', quantity: 3, unitPrice: 6500 })
      .expect(201);
    expect(body.sale).toMatchObject({ itemId: null, total: 19_500 });
    await restaurant
      .post('/api/admin/sales')
      .send({ department: 'bar', description: 'Cocktail', quantity: 1, unitPrice: 5000 })
      .expect(403);
    await restaurant
      .post('/api/admin/sales')
      .send({ department: 'restaurant', quantity: 1, unitPrice: 100 })
      .expect(400);
    await restaurant.get('/api/admin/sales').query({ department: 'bar' }).expect(403);
    expect((await restaurant.get('/api/admin/sales').expect(200)).body.sales).toHaveLength(1);
    expect((await (await h.staff('bar')).get('/api/admin/sales').expect(200)).body.sales).toHaveLength(0);
    expect((await (await h.staff('auditor')).get('/api/admin/sales').expect(200)).body.sales).toHaveLength(1);
    await restaurant
      .post('/api/admin/sales')
      .send({ department: 'restaurant', description: 'Soup', quantity: 1, unitPrice: 100, businessDate: h.day(1) })
      .expect(400);
  });
});

describe('remittances and finance', () => {
  async function trade(h: Harness) {
    const bar = await h.staff('bar');
    await bar
      .post('/api/admin/sales')
      .send({ department: 'bar', description: 'Cocktails', quantity: 4, unitPrice: 5000 })
      .expect(201);
    // A walk-in paid in cash at reception today.
    await h.ctx.bookings.create(
      {
        ...h.guest(await h.makeRoomType({ price: 30_000 }), { checkIn: h.day(0), checkOut: h.day(1) }),
        paymentMethod: 'cash',
      },
      { source: 'walk_in' },
    );
    return bar;
  }

  it('compares what was handed in with what was sold, per department', async () => {
    const h = await createHarness();
    const bar = await trade(h);
    const { body: handed } = await bar
      .post('/api/admin/remittances')
      .send({ department: 'bar', businessDate: h.today(), amount: 15_000, method: 'cash' })
      .expect(201);
    expect(handed.remittance).toMatchObject({ status: 'pending', submittedBy: 'Test Bar' });
    await (
      await h.staff('reception')
    )
      .post('/api/admin/remittances')
      .send({ department: 'reception', businessDate: h.today(), amount: 30_000, method: 'transfer' })
      .expect(201);

    const auditor = await h.staff('auditor');
    let report = (await auditor.get('/api/admin/finance').expect(200)).body;
    let todayBucket = report.buckets.at(-1);
    expect(report.buckets).toHaveLength(14);
    expect(todayBucket.key).toBe(h.today());
    expect(todayBucket.departments.bar).toMatchObject({
      expected: 20_000,
      remitted: 0,
      pending: 15_000,
      variance: -5_000,
    });
    expect(todayBucket.departments.reception).toMatchObject({ expected: 30_000, pending: 30_000, variance: 0 });

    const query = await auditor
      .patch(`/api/admin/remittances/${handed.remittance.id}`)
      .send({ status: 'disputed' })
      .expect(400);
    expect(query.body.error).toMatch(/Say what is wrong/);
    await auditor
      .patch(`/api/admin/remittances/${handed.remittance.id}`)
      .send({ status: 'disputed', reviewNote: '₦5,000 short' })
      .expect(200);
    report = (await auditor.get('/api/admin/finance').expect(200)).body;
    todayBucket = report.buckets.at(-1);
    // Queried money still counts as handed in: the gap is what is really missing.
    expect(todayBucket.departments.bar).toMatchObject({ pending: 0, disputed: 15_000, variance: -5_000 });
    expect(todayBucket.open).toBe(true);
    // Today is still open, so its gap is "still to hand in", not "short".
    expect(report.totals).toMatchObject({ expected: 50_000, pending: 30_000, disputed: 15_000, variance: 0 });
    expect(report.stillToHandIn).toBe(5_000);
  });

  it('groups by week and month', async () => {
    const h = await createHarness();
    await trade(h);
    const manager = await h.admin();
    const weeks = (await manager.get('/api/admin/finance').query({ period: 'week' }).expect(200)).body;
    expect(weeks.buckets).toHaveLength(12);
    expect(weeks.buckets.at(-1).key).toMatch(/^\d{4}-W\d{2}$/);
    expect(weeks.buckets.at(-1).expected).toBe(50_000);
    const months = (await manager.get('/api/admin/finance').query({ period: 'month' }).expect(200)).body;
    expect(months.buckets.at(-1).key).toBe(h.today().slice(0, 7));
    expect(months.totals.expected).toBe(50_000);
    // Weeks run Monday to Sunday.
    for (const b of weeks.buckets) expect(addDays(b.start, 6)).toBe(b.end);
  });

  it('only lets someone else confirm a remittance, and only once', async () => {
    const h = await createHarness();
    const manager = await h.admin();
    const { body } = await manager
      .post('/api/admin/remittances')
      .send({ department: 'restaurant', businessDate: h.today(), amount: 1000, method: 'cash' })
      .expect(201);
    const own = await manager
      .patch(`/api/admin/remittances/${body.remittance.id}`)
      .send({ status: 'confirmed' })
      .expect(403);
    expect(own.body.error).toMatch(/Someone else/);
    const auditor = await h.staff('auditor');
    const ok = await auditor
      .patch(`/api/admin/remittances/${body.remittance.id}`)
      .send({ status: 'confirmed' })
      .expect(200);
    expect(ok.body.remittance).toMatchObject({ status: 'confirmed', reviewedBy: 'Test Auditor' });
    await auditor
      .patch(`/api/admin/remittances/${body.remittance.id}`)
      .send({ status: 'disputed', reviewNote: 'x' })
      .expect(409);
  });

  it('lets whoever handed it in correct a remittance until it is confirmed, keeping the first amount', async () => {
    const h = await createHarness();
    const bar = await h.staff('bar');
    const body = { department: 'bar', businessDate: h.today(), amount: 15_000, method: 'cash' };
    const { body: handed } = await bar.post('/api/admin/remittances').send(body).expect(201);
    const url = `/api/admin/remittances/${handed.remittance.id}`;
    const fix = { businessDate: h.today(), amount: 20_000, method: 'pos', note: 'Miscounted' };

    // Not someone else's, and not by reviewers.
    await (await h.staff('reception')).put(url).send(fix).expect(403);
    await (await h.staff('auditor')).put(url).send(fix).expect(403);
    await bar
      .put(url)
      .send({ ...fix, businessDate: h.day(1) })
      .expect(400);

    const { body: edited } = await bar.put(url).send(fix).expect(200);
    expect(edited.remittance).toMatchObject({
      amount: 20_000,
      method: 'pos',
      note: 'Miscounted',
      status: 'pending',
      originalAmount: 15_000,
      editedBy: 'Test Bar',
      submittedBy: 'Test Bar',
    });
    // A second correction keeps the very first amount on record.
    const { body: again } = await bar
      .put(url)
      .send({ ...fix, amount: 19_000 })
      .expect(200);
    expect(again.remittance).toMatchObject({ amount: 19_000, originalAmount: 15_000 });

    // A queried remittance goes back to "awaiting check" once corrected.
    const auditor = await h.staff('auditor');
    await auditor.patch(url).send({ status: 'disputed', reviewNote: 'Count again' }).expect(200);
    const { body: corrected } = await bar
      .put(url)
      .send({ ...fix, amount: 20_000 })
      .expect(200);
    expect(corrected.remittance).toMatchObject({ status: 'pending', reviewNote: 'Count again' });

    // A manager may correct anyone's; nobody may change a confirmed one.
    await (
      await h.admin()
    )
      .put(url)
      .send({ ...fix, note: 'Checked with bar' })
      .expect(200);
    await auditor.patch(url).send({ status: 'confirmed' }).expect(200);
    const locked = await bar.put(url).send(fix).expect(409);
    expect(locked.body.error).toMatch(/already confirmed/);
  });

  it('keeps departments to their own remittances, and finance to managers and auditors', async () => {
    const h = await createHarness();
    const bar = await h.staff('bar');
    await bar
      .post('/api/admin/remittances')
      .send({ department: 'restaurant', businessDate: h.today(), amount: 1000, method: 'cash' })
      .expect(403);
    await bar.get('/api/admin/remittances').query({ department: 'reception' }).expect(403);
    await bar.get('/api/admin/finance').expect(403);
    await (
      await h.staff('auditor')
    )
      .post('/api/admin/remittances')
      .send({ department: 'bar', businessDate: h.today(), amount: 1000, method: 'cash' })
      .expect(403);
    await (await h.staff('storekeeper')).get('/api/admin/remittances').expect(403);
  });
});

describe('dashboard', () => {
  it('shows occupants, free rooms, stock alerts and money handed in', async () => {
    const { app } = await appFor(loadConfig({ DEMO_MODE: 'true', HOTEL_TIMEZONE: 'Africa/Lagos' }));
    const agent = request.agent(app);
    await agent.post('/api/admin/login').send({ email: 'auditor@example.com', password: 'demo1234' }).expect(200);
    const { body } = await agent.get('/api/admin/stats').expect(200);
    expect(body.guestsInHouse).toBeGreaterThanOrEqual(7);
    expect(body.roomsFreeTonight).toBe(body.totalRooms - body.occupiedTonight);
    expect(body.outOfStockItems).toBe(2);
    expect(body.lowStockItems).toBe(4);
    expect(body.remittancesPending).toBeGreaterThanOrEqual(2);

    // Two weeks of demo trading: the queried bar remittance shows as money missing.
    const report = (await agent.get('/api/admin/finance').expect(200)).body;
    expect(report.totals.expected).toBeGreaterThan(0);
    expect(report.totals.disputed).toBeGreaterThan(0);
    const { body: stock } = await agent.get('/api/admin/inventory').expect(200);
    expect(stock.items.every((i: { total: number }) => i.total >= 0)).toBe(true);
  });
});
