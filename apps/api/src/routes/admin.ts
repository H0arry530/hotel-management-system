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
import { moneyRouter } from './money.js';
import { idParam } from './params.js';
import { roomsRouter } from './rooms.js';
import { staffRouter } from './staff.js';
import { stockRouter } from './stock.js';

export function adminRouter(ctx: AppContext): Router {
  const { config, db, inventory, stock, auth, now } = ctx;
  const router = Router();
  const today = () => todayIn(config.hotel.timezone, now());
  const count = async (sql: string, ...params: unknown[]) => (await db.one<{ n: number }>(sql, params))?.n ?? 0;

  // ---------- session ----------
  router.post('/login', async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const staff = await auth.login(email, password, req.ip ?? '');
    auth.startSession(res, staff);
    res.json({ staff: toSessionStaff(staff) } satisfies SessionResponse);
  });
  router.post('/logout', (_req, res) => {
    auth.endSession(res);
    res.json({ ok: true });
  });
  router.get('/me', async (req, res) => {
    res.json({ staff: await auth.currentStaff(req) } satisfies SessionResponse);
  });

  router.use(auth.requireStaff);

  // ---------- dashboard ----------
  router.get('/stats', auth.allow('dashboard.view'), async (_req, res) => {
    const day = today();
    const activeTypes = await db.query<{ id: number }>('SELECT id FROM room_types WHERE active');
    const sellable = await Promise.all(activeTypes.map((t) => inventory.sellableRooms(db, t.id)));
    const totalRooms = sellable.reduce((a, n) => a + n, 0);

    // Occupancy for the next 14 nights. "Taken" includes unpaid online holds, the same rule the booking form uses.
    const forecast: ForecastNight[] = await Promise.all(
      Array.from({ length: 14 }, async (_, i) => {
        const night = addDays(day, i);
        const free = await Promise.all(
          activeTypes.map((t) => inventory.roomsAvailable(db, t.id, night, addDays(night, 1))),
        );
        return { date: night, occupied: totalRooms - free.reduce((a, n) => a + n, 0), total: totalRooms };
      }),
    );
    const occupiedTonight = forecast[0]?.occupied ?? 0;
    const { summary } = await stock.list();

    const stats: DashboardStats = {
      today: day,
      totalRooms,
      occupiedTonight,
      occupancyPct: totalRooms ? Math.round((occupiedTonight / totalRooms) * 100) : 0,
      arrivalsToday: await count(
        `SELECT COUNT(*)::int AS n FROM bookings WHERE check_in = $1 AND status = 'confirmed'`,
        day,
      ),
      departuresToday: await count(
        `SELECT COUNT(*)::int AS n FROM bookings WHERE check_out <= $1 AND status = 'checked_in'`,
        day,
      ),
      inHouse: await count(`SELECT COUNT(*)::int AS n FROM bookings WHERE status = 'checked_in'`),
      guestsInHouse: await count(`SELECT COALESCE(SUM(guests), 0)::int AS n FROM bookings WHERE status = 'checked_in'`),
      roomsFreeTonight: Math.max(0, totalRooms - occupiedTonight),
      pendingPayment: await count(`SELECT COUNT(*)::int AS n FROM bookings WHERE status = 'pending_payment'`),
      revenueThisMonth: await count(
        `SELECT COALESCE(SUM(total_amount), 0)::bigint AS n FROM bookings
         WHERE payment_status = 'paid' AND to_char(paid_at AT TIME ZONE $1, 'YYYY-MM-DD') >= $2`,
        config.hotel.timezone,
        `${day.slice(0, 8)}01`,
      ),
      outstandingBalance: await count(
        `SELECT COALESCE(SUM(total_amount), 0)::bigint AS n FROM bookings
         WHERE payment_status = 'unpaid' AND status IN ('confirmed', 'checked_in')`,
      ),
      unreadMessages: await count('SELECT COUNT(*)::int AS n FROM messages WHERE NOT is_read'),
      roomsToClean: await count(`SELECT COUNT(*)::int AS n FROM rooms WHERE active AND housekeeping = 'dirty'`),
      roomsOutOfOrder: await count(
        `SELECT COUNT(*)::int AS n FROM rooms WHERE active AND housekeeping = 'out_of_order'`,
      ),
      lowStockItems: summary.lowStock,
      outOfStockItems: summary.outOfStock,
      remittedToday: await count(
        `SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM remittances
         WHERE status <> 'disputed' AND to_char(submitted_at AT TIME ZONE $1, 'YYYY-MM-DD') = $2`,
        config.hotel.timezone,
        day,
      ),
      remittancesPending: await count(`SELECT COUNT(*)::int AS n FROM remittances WHERE status = 'pending'`),
      forecast,
    };
    res.json(stats);
  });

  router.use(frontDeskRouter(ctx));
  router.use(roomsRouter(ctx));
  router.use(stockRouter(ctx));
  router.use(moneyRouter(ctx));
  router.use(staffRouter(ctx));

  // ---------- messages ----------
  router.get('/messages', auth.allow('messages.view'), async (_req, res) => {
    const rows = await db.query<MessageRow>('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 300');
    res.json({ messages: rows.map(toMessage) });
  });

  router.patch('/messages/:id', auth.allow('messages.view'), async (req, res) => {
    const { isRead } = parse(messageUpdateSchema, req.body);
    const changed = await db.run('UPDATE messages SET is_read = $1 WHERE id = $2', [isRead, idParam(req.params.id)]);
    if (!changed) throw new AppError('Not found.', 404);
    res.json({ ok: true });
  });

  // ---------- demo ----------
  router.post('/demo/reset', auth.allow('demo.reset'), async (_req, res) => {
    if (!ctx.demo) throw new AppError('Not found.', 404);
    await ctx.demo.reset();
    res.json({ ok: true, seededAt: (await ctx.demo.seededAt()).toISOString() });
  });

  return router;
}
