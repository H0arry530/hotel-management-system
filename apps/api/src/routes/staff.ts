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
  const getStaff = (id: number) => db.prepare<[number], StaffRow>('SELECT * FROM staff WHERE id = ?').get(id);

  router.get('/staff', manage, (_req, res) => {
    const rows = db.prepare<[], StaffRow>('SELECT * FROM staff ORDER BY active DESC, name').all();
    res.json({ staff: rows.map(toStaffMember) });
  });

  router.post('/staff', manage, (req, res) => {
    const f = parse(staffCreateSchema, req.body);
    if (db.prepare('SELECT 1 FROM staff WHERE email = ?').get(f.email)) {
      throw new AppError('There is already a staff account with that email.', 409);
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO staff (name, email, role, password_hash) VALUES (?, ?, ?, ?)')
      .run(f.name, f.email, f.role, hashPassword(f.password));
    res.status(201).json({ staff: toStaffMember(getStaff(lastInsertRowid)!) });
  });

  router.patch('/staff/:id', manage, (req, res) => {
    const id = idParam(req.params.id);
    const target = getStaff(id);
    if (!target) throw new AppError('Not found.', 404);
    const f = parse(staffUpdateSchema, req.body);

    const losesManager =
      target.role === 'manager' &&
      target.active === 1 &&
      ((f.role !== undefined && f.role !== 'manager') || f.active === false);
    if (losesManager && id === res.locals.staff?.id) {
      throw new AppError("You can't remove your own manager access. Ask another manager.", 409);
    }
    if (losesManager) {
      const managers =
        db.prepare<[], { n: number }>(`SELECT COUNT(*) AS n FROM staff WHERE role = 'manager' AND active = 1`).get()
          ?.n ?? 0;
      if (managers <= 1) throw new AppError('There must be at least one active manager.', 409);
    }

    db.prepare(
      `UPDATE staff SET name = COALESCE(@name, name), role = COALESCE(@role, role),
         active = COALESCE(@active, active), password_hash = COALESCE(@hash, password_hash) WHERE id = @id`,
    ).run({
      id,
      name: f.name ?? null,
      role: f.role ?? null,
      active: f.active === undefined ? null : f.active ? 1 : 0,
      hash: f.password ? hashPassword(f.password) : null,
    });
    res.json({ staff: toStaffMember(getStaff(id)!) });
  });

  return router;
}
