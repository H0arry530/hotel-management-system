// Remittances (money each department hands in) and the finance report.
import { Router, type RequestHandler } from 'express';
import {
  can,
  departmentsFor,
  financeQuerySchema,
  remittanceEditSchema,
  remittanceReviewSchema,
  remittanceSchema,
  remittancesQuerySchema,
  REMITTING_DEPARTMENTS,
} from '@grandhaven/shared';
import type { AppContext } from '../context.js';
import { toRemittance } from '../dto.js';
import { AppError, parse } from '../errors.js';
import { idParam } from './params.js';

export function moneyRouter(ctx: AppContext): Router {
  const { money, auth } = ctx;
  const router = Router();

  /** Departments whose remittances this person may see: all for reviewers, else their own. */
  const visibleDepartments = (role: Parameters<typeof can>[0]) =>
    can(role, 'remittances.review') ? [...REMITTING_DEPARTMENTS] : departmentsFor(role, REMITTING_DEPARTMENTS);

  const submitOrReview: RequestHandler = (_req, res, next) => {
    const role = res.locals.staff?.role;
    if (can(role, 'remittances.submit') || can(role, 'remittances.review')) next();
    else res.status(403).json({ error: 'Your role does not have access to this. Ask a manager.' });
  };

  router.get('/remittances', submitOrReview, async (req, res) => {
    const q = parse(remittancesQuerySchema, req.query);
    const visible = visibleDepartments(res.locals.staff?.role);
    if (q.department && !visible.includes(q.department)) {
      throw new AppError("You can only see your own department's remittances.", 403);
    }
    const rows = await money.list({ departments: q.department ? [q.department] : visible, status: q.status });
    res.json({ remittances: rows.map(toRemittance) });
  });

  router.post('/remittances', auth.allow('remittances.submit'), async (req, res) => {
    const input = parse(remittanceSchema, req.body);
    if (!departmentsFor(res.locals.staff?.role, REMITTING_DEPARTMENTS).includes(input.department)) {
      throw new AppError('You can only hand in money for your own department.', 403);
    }
    const remittance = await money.submit(input, res.locals.staff?.id ?? null);
    res.status(201).json({ remittance: toRemittance(remittance) });
  });

  router.put('/remittances/:id', auth.allow('remittances.submit'), async (req, res) => {
    const remittance = await money.edit(
      idParam(req.params.id),
      parse(remittanceEditSchema, req.body),
      res.locals.staff!,
    );
    res.json({ remittance: toRemittance(remittance) });
  });

  router.patch('/remittances/:id', auth.allow('remittances.review'), async (req, res) => {
    const remittance = await money.review(
      idParam(req.params.id),
      parse(remittanceReviewSchema, req.body),
      res.locals.staff?.id ?? null,
    );
    res.json({ remittance: toRemittance(remittance) });
  });

  router.get('/finance', auth.allow('finance.view'), async (req, res) => {
    const { period, end } = parse(financeQuerySchema, req.query);
    res.json(await money.finance(period, end));
  });

  return router;
}
