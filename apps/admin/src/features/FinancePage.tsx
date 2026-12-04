import { motion } from 'motion/react';
import { useState } from 'react';
import {
  DEPARTMENT_LABELS,
  FINANCE_PERIODS,
  REMITTING_DEPARTMENTS,
  type DepartmentFigures,
  type FinanceBucket,
  type FinancePeriod,
  type FinanceReport,
} from '@grandhaven/shared';
import { formatMoney, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, cn, Skeleton } from '@grandhaven/shared/ui';
import { PageHeader, Panel } from './PageHeader';
import { useFinance } from './queries';

const PERIOD_LABELS: Record<FinancePeriod, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly' };
const SPAN: Record<FinancePeriod, string> = { day: '14 days', week: '12 weeks', month: '12 months' };

export default function FinancePage() {
  const [period, setPeriod] = useState<FinancePeriod>('day');
  const report = useFinance({ period });
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const money = (n: number) => formatMoney(n, currency);

  return (
    <>
      <PageHeader eyebrow="Money" title="Finance" />
      <div role="tablist" aria-label="Period" className="mb-6 flex gap-2">
        {FINANCE_PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={period === p}
            onClick={() => setPeriod(p)}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-medium ring-1 transition',
              period === p ? 'bg-ink text-canvas-50 ring-ink' : 'bg-white ring-ink/10 hover:ring-ink/30',
            )}
          >
            {PERIOD_LABELS[p]}
          </button>
        ))}
      </div>
      {report.error && <Alert tone="error">{report.error.message}</Alert>}
      {report.isPending ? (
        <Skeleton className="h-96" />
      ) : (
        report.data && (
          <>
            <Summary report={report.data} money={money} />
            <Panel title={`Expected and handed in: last ${SPAN[report.data.period]}`} className="mt-6">
              <FinanceChart buckets={report.data.buckets} money={money} />
            </Panel>
            <Panel title="By department" className="mt-8">
              <FinanceTable report={report.data} money={money} />
            </Panel>
          </>
        )
      )}
    </>
  );
}

function Summary({ report, money }: { report: FinanceReport; money: (n: number) => string }) {
  const t = report.totals;
  const short = t.variance < 0;
  return (
    <p className="rounded-2xl bg-white px-5 py-4 text-sm ring-1 ring-ink/5" aria-live="polite">
      Over the last {SPAN[report.period]}, <b>{money(t.expected)}</b> was expected and <b>{money(t.remitted)}</b>{' '}
      confirmed as handed in{t.pending > 0 && <>, with {money(t.pending)} awaiting check</>}
      {t.disputed > 0 && <> and {money(t.disputed)} queried</>}.{' '}
      {short ? (
        <b className="text-danger">{money(-t.variance)} is short.</b>
      ) : (
        <b className="text-success">Nothing is short.</b>
      )}{' '}
      {report.stillToHandIn > 0 && (
        <span className="text-warn">{money(report.stillToHandIn)} of today's takings is still to be handed in. </span>
      )}
      Guests also paid {money(t.onlinePayments)} online, and {money(t.purchases)} was spent on stock.
    </p>
  );
}

function FinanceChart({ buckets, money }: { buckets: FinanceBucket[]; money: (n: number) => string }) {
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.expected, handedIn(b))));
  const pct = (n: number) => `${Math.max((n / max) * 100, n > 0 ? 2 : 0)}%`;
  return (
    <>
      <div aria-hidden className="mb-4 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-canvas-300" /> Expected
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-deep-700" /> Handed in
        </span>
      </div>
      <div aria-hidden className="flex h-56 items-end gap-1 relative overflow-x-auto sm:gap-2">
        {buckets.map((b, i) => (
          <div key={b.key} className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-2">
            <div className="flex h-full w-full items-end justify-center gap-0.5">
              <motion.div
                className="w-1/2 max-w-5 rounded-t-md bg-canvas-300"
                initial={{ height: 0 }}
                animate={{ height: pct(b.expected) }}
                transition={{ delay: i * 0.03, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />
              <motion.div
                className={cn(
                  'w-1/2 max-w-5 rounded-t-md',
                  b.variance >= 0 ? 'bg-deep-700' : b.open ? 'bg-warn' : 'bg-danger',
                )}
                initial={{ height: 0 }}
                animate={{ height: pct(handedIn(b)) }}
                transition={{ delay: 0.1 + i * 0.03, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <span className="text-[10px] whitespace-nowrap text-muted sm:text-xs">{b.label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Expected and handed in, by period</caption>
        <thead>
          <tr>
            <th>Period</th>
            <th>Expected</th>
            <th>Handed in</th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.key}>
              <td>{b.label}</td>
              <td>{money(b.expected)}</td>
              <td>{money(handedIn(b))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Everything handed in: confirmed, awaiting check, or queried. */
const handedIn = (f: DepartmentFigures) => f.remitted + f.pending + f.disputed;

function Variance({ value, open = false, money }: { value: number; open?: boolean; money: (n: number) => string }) {
  // In a period that includes today, a gap is money still coming in, not money missing.
  if (value < 0 && open) return <span className="text-warn">{money(-value)} still to hand in</span>;
  if (value < 0) return <span className="font-semibold text-danger">{money(-value)} short</span>;
  if (value > 0) return <span className="text-success">{money(value)} over</span>;
  return <span className="text-muted">Balanced</span>;
}

function DeptCell({ f, open = false, money }: { f: DepartmentFigures; open?: boolean; money: (n: number) => string }) {
  if (f.expected === 0 && handedIn(f) === 0) return <span className="text-muted">—</span>;
  return (
    <>
      <span className="tabular-nums">{money(f.remitted)}</span>
      <span className="text-muted"> of {money(f.expected)}</span>
      {f.pending > 0 && <span className="block text-xs text-warn">{money(f.pending)} awaiting check</span>}
      {f.disputed > 0 && <span className="block text-xs text-danger">{money(f.disputed)} queried</span>}
      {f.variance < 0 && (
        <span className="block text-xs">
          <Variance value={f.variance} open={open} money={money} />
        </span>
      )}
    </>
  );
}

function FinanceTable({ report, money }: { report: FinanceReport; money: (n: number) => string }) {
  const rows = [...report.buckets].reverse();
  const th = 'px-3 py-3 font-semibold';
  const td = 'px-3 py-3 align-top';
  return (
    <div className="-mx-6 relative overflow-x-auto">
      <table className="w-full min-w-[980px] text-left text-sm">
        <thead className="border-b border-ink/5 text-xs tracking-[0.1em] text-muted uppercase">
          <tr>
            <th className={`${th} pl-6`}>Period</th>
            {REMITTING_DEPARTMENTS.map((d) => (
              <th key={d} className={th}>
                {DEPARTMENT_LABELS[d]}
              </th>
            ))}
            <th className={th}>Expected</th>
            <th className={th}>Handed in</th>
            <th className={th}>Difference</th>
            <th className={th}>Online</th>
            <th className={`${th} pr-6`}>Stock bought</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/5">
          {rows.map((b) => (
            <tr key={b.key}>
              <th scope="row" className={`${td} pl-6 font-semibold`}>
                {b.label}
              </th>
              {REMITTING_DEPARTMENTS.map((d) => (
                <td key={d} className={td}>
                  <DeptCell f={b.departments[d]} open={b.open} money={money} />
                </td>
              ))}
              <td className={`${td} tabular-nums`}>{money(b.expected)}</td>
              <td className={`${td} tabular-nums`}>
                {money(b.remitted)}
                {b.pending > 0 && <span className="block text-xs text-warn">+{money(b.pending)} awaiting</span>}
                {b.disputed > 0 && <span className="block text-xs text-danger">+{money(b.disputed)} queried</span>}
              </td>
              <td className={td}>
                <Variance value={b.variance} open={b.open} money={money} />
              </td>
              <td className={`${td} tabular-nums`}>{money(b.onlinePayments)}</td>
              <td className={`${td} pr-6 tabular-nums`}>{money(b.purchases)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-ink/10 font-semibold">
          <tr>
            <th scope="row" className={`${td} pl-6`}>
              Total
            </th>
            {REMITTING_DEPARTMENTS.map((d) => (
              <td key={d} className={td}>
                <DeptCell f={report.totals.departments[d]} money={money} />
              </td>
            ))}
            <td className={`${td} tabular-nums`}>{money(report.totals.expected)}</td>
            <td className={`${td} tabular-nums`}>{money(report.totals.remitted)}</td>
            <td className={td}>
              <Variance value={report.totals.variance} money={money} />
            </td>
            <td className={`${td} tabular-nums`}>{money(report.totals.onlinePayments)}</td>
            <td className={`${td} pr-6 tabular-nums`}>{money(report.totals.purchases)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
