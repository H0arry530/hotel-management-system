// Staff accounts (managers only).
import { Router } from 'express';
import { staffCreateSchema, staffUpdateSchema } from '@grandhaven/shared';
import type { AppContext } from '../context.js';
import type { StaffRow } from '../db.js';
import { toStaffMember } from '../dto.js';
import { AppError, parse } from '../errors.js';
import { hashPassword } from '../passwords.js';
import { idParam } from './params.js';

export function staffRouter(ctx: AppContext): Router {
  const { db, auth } = ctx;
  const router = Router();
  const manage = auth.allow('staff.manage');
  const getStaff = async (id: number) => (await db.one<StaffRow>('SELECT * FROM staff WHERE id = $1', [id]))!;

  router.get('/staff', manage, async (_req, res) => {
    const rows = await db.query<StaffRow>('SELECT * FROM staff ORDER BY active DESC, name');
    res.json({ staff: rows.map(toStaffMember) });
  });

  router.post('/staff', manage, async (req, res) => {
    const f = parse(staffCreateSchema, req.body);
    if (await db.one('SELECT 1 FROM staff WHERE email = $1', [f.email])) {
      throw new AppError('There is already a staff account with that email.', 409);
    }
    const row = await db.one<{ id: number }>(
      'INSERT INTO staff (name, email, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id',
      [f.name, f.email, f.role, hashPassword(f.password)],
    );
    res.status(201).json({ staff: toStaffMember(await getStaff(row!.id)) });
  });

  router.patch('/staff/:id', manage, async (req, res) => {
    const id = idParam(req.params.id);
    const f = parse(staffUpdateSchema, req.body);
    await db.tx(async (tx) => {
      // Managers are counted under a lock, so two managers can't demote each other at once.
      await tx.query(`SELECT id FROM staff WHERE role = 'manager' FOR UPDATE`);
      const target = await tx.one<StaffRow>('SELECT * FROM staff WHERE id = $1', [id]);
      if (!target) throw new AppError('Not found.', 404);

      const losesManager =
        target.role === 'manager' &&
        target.active &&
        ((f.role !== undefined && f.role !== 'manager') || f.active === false);
      if (losesManager && id === res.locals.staff?.id) {
        throw new AppError("You can't remove your own manager access. Ask another manager.", 409);
      }
      if (losesManager) {
        const managers = await tx.one<{ n: number }>(
          `SELECT COUNT(*)::int AS n FROM staff WHERE role = 'manager' AND active`,
        );
        if ((managers?.n ?? 0) <= 1) throw new AppError('There must be at least one active manager.', 409);
      }

      await tx.run(
        `UPDATE staff SET name = COALESCE($2, name), role = COALESCE($3, role),
           active = COALESCE($4, active), password_hash = COALESCE($5, password_hash) WHERE id = $1`,
        [id, f.name ?? null, f.role ?? null, f.active ?? null, f.password ? hashPassword(f.password) : null],
      );
    });
    res.json({ staff: toStaffMember(await getStaff(id)) });
  });

  return router;
}
