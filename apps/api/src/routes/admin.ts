// The staff API (/api/admin). Everything after the session routes needs a login, and each
// route checks the staff member's role against the shared PERMISSIONS table.
import { Router } from 'express';
import { addDays, loginSchema, messageUpdateSchema, todayIn } from '@grandhaven/shared';
import type { DashboardStats, ForecastNight, SessionResponse } from '@grandhaven/shared';
import { toSessionStaff } from '../auth.js';
import type { AppContext } from '../context.js';
import type { MessageRow } from '../db.js';
import { toMessage } from '../dto.js';
import { AppError, parse } from '../errors.js';
import { frontDeskRouter } from './frontDesk.js';
import { idParam } from './params.js';
import { roomsRouter } from './rooms.js';
import { staffRouter } from './staff.js';

export function adminRouter(ctx: AppContext): Router {
  const { config, db, inventory, auth, now } = ctx;
  const router = Router();
  const today = () => todayIn(config.hotel.timezone, now());
  const count = (sql: string, ...params: unknown[]) => db.prepare<unknown[], { n: number }>(sql).get(...params)?.n ?? 0;

  // ---------- session ----------
  router.post('/login', (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const staff = auth.login(email, password, req.ip ?? '');
    auth.startSession(res, staff);
    res.json({ staff: toSessionStaff(staff) } satisfies SessionResponse);
  });
  router.post('/logout', (_req, res) => {
    auth.endSession(res);
    res.json({ ok: true });
  });
  router.get('/me', (req, res) => {
    res.json({ staff: auth.currentStaff(req) } satisfies SessionResponse);
  });

  router.use(auth.requireStaff);

  // ---------- dashboard ----------
  router.get('/stats', auth.allow('dashboard.view'), (_req, res) => {
    const day = today();
    const activeTypes = db.prepare<[], { id: number }>('SELECT id FROM room_types WHERE active = 1').all();
    const totalRooms = activeTypes.reduce((sum, t) => sum + inventory.sellableRooms(t.id), 0);

    // Occupancy for the next 14 nights. "Taken" includes unpaid online holds, the same rule the booking form uses.
    const forecast: ForecastNight[] = Array.from({ length: 14 }, (_, i) => {
      const night = addDays(day, i);
      const free = activeTypes.reduce((sum, t) => sum + inventory.roomsAvailable(t.id, night, addDays(night, 1)), 0);
      return { date: night, occupied: totalRooms - free, total: totalRooms };
    });
    const occupiedTonight = forecast[0]?.occupied ?? 0;

    const stats: DashboardStats = {
      today: day,
      totalRooms,
      occupiedTonight,
      occupancyPct: totalRooms ? Math.round((occupiedTonight / totalRooms) * 100) : 0,
      arrivalsToday: count(`SELECT COUNT(*) AS n FROM bookings WHERE check_in = ? AND status = 'confirmed'`, day),
      departuresToday: count(`SELECT COUNT(*) AS n FROM bookings WHERE check_out <= ? AND status = 'checked_in'`, day),
      inHouse: count(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'checked_in'`),
      pendingPayment: count(`SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending_payment'`),
      revenueThisMonth: count(
        `SELECT COALESCE(SUM(total_amount), 0) AS n FROM bookings WHERE payment_status = 'paid' AND substr(paid_at, 1, 10) >= ?`,
        `${day.slice(0, 8)}01`,
      ),
      outstandingBalance: count(
        `SELECT COALESCE(SUM(total_amount), 0) AS n FROM bookings
         WHERE payment_status = 'unpaid' AND status IN ('confirmed', 'checked_in')`,
      ),
      unreadMessages: count('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0'),
      roomsToClean: count(`SELECT COUNT(*) AS n FROM rooms WHERE active = 1 AND housekeeping = 'dirty'`),
      roomsOutOfOrder: count(`SELECT COUNT(*) AS n FROM rooms WHERE active = 1 AND housekeeping = 'out_of_order'`),
      forecast,
    };
    res.json(stats);
  });

  router.use(frontDeskRouter(ctx));
  router.use(roomsRouter(ctx));
  router.use(staffRouter(ctx));

  // ---------- messages ----------
  router.get('/messages', auth.allow('messages.view'), (_req, res) => {
    const rows = db.prepare<[], MessageRow>('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 300').all();
    res.json({ messages: rows.map(toMessage) });
  });

  router.patch('/messages/:id', auth.allow('messages.view'), (req, res) => {
    const { isRead } = parse(messageUpdateSchema, req.body);
    const changed = db
      .prepare('UPDATE messages SET is_read = ? WHERE id = ?')
      .run(isRead ? 1 : 0, idParam(req.params.id)).changes;
    if (!changed) throw new AppError('Not found.', 404);
    res.json({ ok: true });
  });

  // ---------- demo ----------
  router.post('/demo/reset', auth.allow('demo.reset'), (_req, res) => {
    if (!ctx.demo) throw new AppError('Not found.', 404);
    ctx.demo.reset();
    res.json({ ok: true, seededAt: ctx.demo.seededAt.toISOString() });
  });

  return router;
}
