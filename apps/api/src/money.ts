// Money handed in by each department (remittances), and the finance report that compares it
// with what should have come in: recorded bar and restaurant sales, and payments taken at the
// reception desk.
import {
  addDays,
  REMITTING_DEPARTMENTS,
  todayIn,
  type DepartmentFigures,
  type FinanceBucket,
  type FinancePeriod,
  type FinanceReport,
  type RemittanceEdit,
  type RemittanceRequest,
  type RemittanceReview,
  type RemittanceStatus,
  type RemittingDepartment,
  type SessionStaff,
} from '@grandhaven/shared';
import type { Config } from './config.js';
import type { Db, RemittanceRow } from './db.js';
import { AppError } from './errors.js';

interface MoneyDeps {
  db: Db;
  config: Config;
  now: () => Date;
}

export const REMITTANCE_SELECT = `SELECT r.*, s.name AS submitted_by_name, v.name AS reviewed_by_name,
    e.name AS edited_by_name
  FROM remittances r LEFT JOIN staff s ON s.id = r.submitted_by LEFT JOIN staff v ON v.id = r.reviewed_by
  LEFT JOIN staff e ON e.id = r.edited_by`;

export interface RemittanceWithNames extends RemittanceRow {
  submitted_by_name: string | null;
  reviewed_by_name: string | null;
  edited_by_name: string | null;
}

// ---------- calendar buckets ----------

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const fmt = (day: string, options: Intl.DateTimeFormatOptions) =>
  utc(day).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

/** Monday of the week a day falls in. */
function mondayOf(day: string): string {
  const weekday = (utc(day).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -weekday);
}

/** ISO week key, e.g. "2026-W49" (the week belongs to the year of its Thursday). */
function isoWeekKey(monday: string): string {
  const thursday = utc(addDays(monday, 3));
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
}

interface BucketFrame {
  key: string;
  label: string;
  start: string;
  end: string;
}

/** 14 days, 12 weeks or 12 months, oldest first, ending with the one containing `end`. */
export function buckets(period: FinancePeriod, end: string): BucketFrame[] {
  const frames: BucketFrame[] = [];
  if (period === 'day') {
    for (let i = 13; i >= 0; i--) {
      const day = addDays(end, -i);
      frames.push({
        key: day,
        label: fmt(day, { weekday: 'short', day: 'numeric', month: 'short' }),
        start: day,
        end: day,
      });
    }
  } else if (period === 'week') {
    const last = mondayOf(end);
    for (let i = 11; i >= 0; i--) {
      const start = addDays(last, -7 * i);
      const stop = addDays(start, 6);
      frames.push({
        key: isoWeekKey(start),
        label: `${fmt(start, { day: 'numeric', month: 'short' })} – ${fmt(stop, { day: 'numeric', month: 'short' })}`,
        start,
        end: stop,
      });
    }
  } else {
    const [y, m] = end.split('-').map(Number);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(y!, m! - 1 - i, 1));
      const month = d.toISOString().slice(0, 7);
      frames.push({
        key: month,
        label: fmt(`${month}-01`, { month: 'short', year: 'numeric' }),
        start: `${month}-01`,
        end: lastDayOfMonth(month),
      });
    }
  }
  return frames;
}

const emptyFigures = (): DepartmentFigures => ({ expected: 0, remitted: 0, pending: 0, disputed: 0, variance: 0 });

function addFigures(into: DepartmentFigures, from: DepartmentFigures) {
  into.expected += from.expected;
  into.remitted += from.remitted;
  into.pending += from.pending;
  into.disputed += from.disputed;
  into.variance = into.remitted + into.pending + into.disputed - into.expected;
}

export type MoneyService = ReturnType<typeof createMoneyService>;

export function createMoneyService({ db, config, now }: MoneyDeps) {
  const today = () => todayIn(config.hotel.timezone, now());
  const get = async (id: number, q: Db = db) =>
    q.one<RemittanceWithNames>(`${REMITTANCE_SELECT} WHERE r.id = $1`, [id]);

  return {
    async submit(input: RemittanceRequest, staffId: number | null): Promise<RemittanceWithNames> {
      if (input.businessDate > today()) throw new AppError('The date cannot be in the future.');
      const row = await db.one<{ id: number }>(
        `INSERT INTO remittances (department, business_date, amount, method, note, submitted_by, submitted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [input.department, input.businessDate, input.amount, input.method, input.note, staffId, now()],
      );
      return (await get(row!.id))!;
    },

    /**
     * Corrects a remittance before it is confirmed: only by whoever handed it in, or a manager.
     * A queried one goes back to "awaiting check". The first amount is kept for the record.
     */
    async edit(id: number, input: RemittanceEdit, staff: SessionStaff): Promise<RemittanceWithNames> {
      if (input.businessDate > today()) throw new AppError('The date cannot be in the future.');
      await db.tx(async (tx) => {
        const r = await tx.one<RemittanceRow>('SELECT * FROM remittances WHERE id = $1 FOR UPDATE', [id]);
        if (!r) throw new AppError('Remittance not found.', 404);
        if (staff.role !== 'manager' && r.submitted_by !== staff.id) {
          throw new AppError('You can only edit remittances you handed in.', 403);
        }
        if (r.status === 'confirmed') {
          throw new AppError('This remittance is already confirmed, so it can no longer be changed.', 409);
        }
        await tx.run(
          `UPDATE remittances SET business_date = $2, amount = $3, method = $4, note = $5, status = 'pending',
             original_amount = CASE WHEN original_amount IS NULL AND amount <> $3 THEN amount ELSE original_amount END,
             edited_by = $6, edited_at = $7
           WHERE id = $1`,
          [id, input.businessDate, input.amount, input.method, input.note, staff.id, now()],
        );
      });
      return (await get(id))!;
    },

    list(query: { departments: readonly string[]; status?: RemittanceStatus | undefined }) {
      return db.query<RemittanceWithNames>(
        `${REMITTANCE_SELECT}
         WHERE r.department = ANY($1::text[]) AND ($2::text IS NULL OR r.status = $2)
         ORDER BY r.business_date DESC, r.submitted_at DESC, r.id DESC LIMIT 500`,
        [query.departments, query.status ?? null],
      );
    },

    /** An auditor or manager confirms the money arrived, or queries it. Someone else must check your own. */
    async review(id: number, input: RemittanceReview, staffId: number | null): Promise<RemittanceWithNames> {
      await db.tx(async (tx) => {
        const r = await tx.one<RemittanceRow>('SELECT * FROM remittances WHERE id = $1 FOR UPDATE', [id]);
        if (!r) throw new AppError('Remittance not found.', 404);
        if (r.submitted_by !== null && r.submitted_by === staffId) {
          throw new AppError('Someone else must check a remittance you handed in.', 403);
        }
        if (r.status === 'confirmed') throw new AppError('This remittance is already confirmed.', 409);
        if (input.status === 'disputed' && !input.reviewNote) {
          throw new AppError('Say what is wrong, e.g. "₦5,000 short".');
        }
        await tx.run(
          'UPDATE remittances SET status = $1, review_note = $2, reviewed_by = $3, reviewed_at = $4 WHERE id = $5',
          [input.status, input.reviewNote, staffId, now(), id],
        );
      });
      return (await get(id))!;
    },

    async finance(period: FinancePeriod, endDay?: string): Promise<FinanceReport> {
      const day = today();
      const frames = buckets(period, endDay ?? day);
      const from = frames[0]!.start;
      const to = frames.at(-1)!.end;
      const tz = config.hotel.timezone;

      const [sales, desk, online, remitted, purchases] = await Promise.all([
        db.query<{ department: RemittingDepartment; day: string; total: number }>(
          `SELECT department, business_date AS day, SUM(total)::bigint AS total FROM sales
           WHERE business_date BETWEEN $1 AND $2 GROUP BY department, business_date`,
          [from, to],
        ),
        db.query<{ day: string; total: number }>(
          `SELECT to_char(paid_at AT TIME ZONE $3, 'YYYY-MM-DD') AS day, SUM(total_amount)::bigint AS total
           FROM bookings WHERE payment_status = 'paid' AND payment_method IN ('cash', 'pos', 'transfer')
             AND to_char(paid_at AT TIME ZONE $3, 'YYYY-MM-DD') BETWEEN $1 AND $2 GROUP BY 1`,
          [from, to, tz],
        ),
        db.query<{ day: string; total: number }>(
          `SELECT to_char(paid_at AT TIME ZONE $3, 'YYYY-MM-DD') AS day, SUM(total_amount)::bigint AS total
           FROM bookings WHERE payment_status = 'paid' AND payment_method = 'paystack'
             AND to_char(paid_at AT TIME ZONE $3, 'YYYY-MM-DD') BETWEEN $1 AND $2 GROUP BY 1`,
          [from, to, tz],
        ),
        db.query<{ department: RemittingDepartment; day: string; status: RemittanceStatus; total: number }>(
          `SELECT department, business_date AS day, status, SUM(amount)::bigint AS total FROM remittances
           WHERE business_date BETWEEN $1 AND $2 GROUP BY department, business_date, status`,
          [from, to],
        ),
        db.query<{ day: string; total: number }>(
          `SELECT business_date AS day, SUM(quantity * unit_cost)::bigint AS total FROM stock_movements
           WHERE kind = 'purchase' AND business_date BETWEEN $1 AND $2 GROUP BY business_date`,
          [from, to],
        ),
      ]);

      const frameOf = (day: string) => frames.find((f) => day >= f.start && day <= f.end);
      const result: FinanceBucket[] = frames.map((f) => ({
        ...f,
        ...emptyFigures(),
        departments: Object.fromEntries(REMITTING_DEPARTMENTS.map((d) => [d, emptyFigures()])) as Record<
          RemittingDepartment,
          DepartmentFigures
        >,
        onlinePayments: 0,
        purchases: 0,
        open: f.end >= day,
      }));
      const bucketOf = (day: string) => {
        const f = frameOf(day);
        return f ? result.find((b) => b.key === f.key) : undefined;
      };

      for (const s of sales) {
        const b = bucketOf(s.day);
        if (b && s.department in b.departments) b.departments[s.department].expected += s.total;
      }
      for (const d of desk) {
        const b = bucketOf(d.day);
        if (b) b.departments.reception.expected += d.total;
      }
      for (const o of online) {
        const b = bucketOf(o.day);
        if (b) b.onlinePayments += o.total;
      }
      for (const r of remitted) {
        const b = bucketOf(r.day);
        if (!b || !(r.department in b.departments)) continue;
        const figures = b.departments[r.department];
        if (r.status === 'confirmed') figures.remitted += r.total;
        else if (r.status === 'pending') figures.pending += r.total;
        else figures.disputed += r.total;
      }
      for (const p of purchases) {
        const b = bucketOf(p.day);
        if (b) b.purchases += p.total;
      }

      const totals: FinanceReport['totals'] = {
        start: from,
        end: to,
        ...emptyFigures(),
        departments: Object.fromEntries(REMITTING_DEPARTMENTS.map((d) => [d, emptyFigures()])) as Record<
          RemittingDepartment,
          DepartmentFigures
        >,
        onlinePayments: 0,
        purchases: 0,
        open: result.some((b) => b.open),
      };
      let stillToHandIn = 0;
      const closedVariance = Object.fromEntries(REMITTING_DEPARTMENTS.map((d) => [d, 0])) as Record<
        RemittingDepartment,
        number
      >;
      for (const b of result) {
        for (const d of REMITTING_DEPARTMENTS) {
          const figures = b.departments[d];
          figures.variance = figures.remitted + figures.pending + figures.disputed - figures.expected;
          addFigures(b, figures);
          addFigures(totals.departments[d], figures);
          if (!b.open) closedVariance[d] += figures.variance;
        }
        totals.expected += b.expected;
        totals.remitted += b.remitted;
        totals.pending += b.pending;
        totals.disputed += b.disputed;
        // Money still coming in for today is not "missing".
        if (b.open) stillToHandIn += Math.max(0, -b.variance);
        else totals.variance += b.variance;
        totals.onlinePayments += b.onlinePayments;
        totals.purchases += b.purchases;
      }
      for (const d of REMITTING_DEPARTMENTS) totals.departments[d].variance = closedVariance[d];
      return { period, buckets: result, totals, stillToHandIn };
    },
  };
}
