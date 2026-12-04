// Products, stock levels, the stock history, and bar/restaurant sales.
import { Router } from 'express';
import {
  adjustmentSchema,
  departmentsFor,
  issueSchema,
  itemSchema,
  movementsQuerySchema,
  purchaseSchema,
  saleSchema,
  SALES_DEPARTMENTS,
  salesQuerySchema,
} from '@grandhaven/shared';
import type { AppContext } from '../context.js';
import { toMovement, toSale } from '../dto.js';
import { AppError, parse } from '../errors.js';
import { toInventoryItem } from '../stock.js';
import { idParam } from './params.js';

export function stockRouter(ctx: AppContext): Router {
  const { stock, auth } = ctx;
  const router = Router();

  router.get('/inventory', auth.allow('inventory.view'), async (_req, res) => {
    res.json(await stock.list());
  });

  router.post('/inventory/items', auth.allow('inventory.manage'), async (req, res) => {
    const item = await stock.saveItem(null, parse(itemSchema, req.body));
    res.status(201).json({ item: toInventoryItem(item) });
  });

  router.put('/inventory/items/:id', auth.allow('inventory.manage'), async (req, res) => {
    const item = await stock.saveItem(idParam(req.params.id), parse(itemSchema, req.body));
    res.json({ item: toInventoryItem(item) });
  });

  router.delete('/inventory/items/:id', auth.allow('inventory.manage'), async (req, res) => {
    await stock.deleteItem(idParam(req.params.id));
    res.json({ ok: true });
  });

  router.get('/inventory/movements', auth.allow('inventory.view'), async (req, res) => {
    const rows = await stock.movements(parse(movementsQuerySchema, req.query));
    res.json({ movements: rows.map(toMovement) });
  });

  router.post('/inventory/purchases', auth.allow('inventory.purchase'), async (req, res) => {
    const movement = await stock.purchase(parse(purchaseSchema, req.body), res.locals.staff?.id ?? null);
    res.status(201).json({ movement: toMovement(movement) });
  });

  router.post('/inventory/issues', auth.allow('inventory.issue'), async (req, res) => {
    const movement = await stock.issue(parse(issueSchema, req.body), res.locals.staff?.id ?? null);
    res.status(201).json({ movement: toMovement(movement) });
  });

  router.post('/inventory/adjustments', auth.allow('inventory.adjust'), async (req, res) => {
    const movement = await stock.adjust(parse(adjustmentSchema, req.body), res.locals.staff?.id ?? null);
    res.status(201).json({ movement: toMovement(movement) });
  });

  // ---------- sales ----------
  router.get('/sales', auth.allow('sales.view'), async (req, res) => {
    const q = parse(salesQuerySchema, req.query);
    const allowed = departmentsFor(res.locals.staff?.role, SALES_DEPARTMENTS);
    if (q.department && !allowed.includes(q.department)) {
      throw new AppError("You can only see your own department's sales.", 403);
    }
    const rows = await stock.sales({ departments: q.department ? [q.department] : allowed, from: q.from, to: q.to });
    res.json({ sales: rows.map(toSale) });
  });

  router.post('/sales', auth.allow('sales.record'), async (req, res) => {
    const input = parse(saleSchema, req.body);
    if (!departmentsFor(res.locals.staff?.role, SALES_DEPARTMENTS).includes(input.department)) {
      throw new AppError('You can only record sales for your own department.', 403);
    }
    const sale = await stock.recordSale(input, res.locals.staff?.id ?? null);
    res.status(201).json({ sale: toSale(sale) });
  });

  return router;
}
