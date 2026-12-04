import { ArrowRight, Plus, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import {
  DEPARTMENT_LABELS,
  MOVEMENT_KINDS,
  MOVEMENT_LABELS,
  STOCK_LOCATIONS,
  STOCK_STATUS_LABELS,
  type InventoryItem,
  type InventorySummary,
  type MovementKind,
  type StockStatus,
} from '@grandhaven/shared';
import { formatDate, formatMoney, plural, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Badge, Button, cn, Input, Select, Skeleton, type Tone } from '@grandhaven/shared/ui';
import { StockDialog, type StockAction } from './InventoryDialogs';
import { PageHeader, Panel } from './PageHeader';
import { useCan, useInventory, useMovements } from './queries';

const STATUS_TONES: Record<StockStatus, Tone> = { ok: 'success', low: 'warn', out: 'danger' };

export function StockBadge({ status }: { status: StockStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STOCK_STATUS_LABELS[status]}</Badge>;
}

type Tab = 'stock' | 'history';
type StatusFilter = 'all' | 'low' | 'out';

export default function InventoryPage() {
  const [tab, setTab] = useState<Tab>('stock');
  const [dialog, setDialog] = useState<{ action: StockAction; item: InventoryItem | null } | null>(null);
  const inventory = useInventory();
  const canManage = useCan('inventory.manage');
  const categories = [...new Set(inventory.data?.items.map((i) => i.category) ?? [])].sort();

  return (
    <>
      <PageHeader
        eyebrow="Store & stock"
        title="Inventory"
        actions={
          canManage && (
            <Button onClick={() => setDialog({ action: 'item', item: null })}>
              <Plus className="size-4" /> Add product
            </Button>
          )
        }
      />
      {inventory.error && <Alert tone="error">{inventory.error.message}</Alert>}
      {inventory.isPending ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        inventory.data && <SummaryCards summary={inventory.data.summary} />
      )}

      <div role="tablist" aria-label="Inventory view" className="mt-8 mb-5 flex gap-2">
        {(['stock', 'history'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-medium ring-1 transition',
              tab === t ? 'bg-ink text-canvas-50 ring-ink' : 'bg-white ring-ink/10 hover:ring-ink/30',
            )}
          >
            {t === 'stock' ? 'Stock levels' : 'Stock history'}
          </button>
        ))}
      </div>

      {tab === 'stock' ? (
        inventory.data && (
          <StockList
            items={inventory.data.items}
            categories={categories}
            onAction={(action, item) => setDialog({ action, item })}
          />
        )
      ) : (
        <StockHistory />
      )}

      <StockDialog
        action={dialog?.action ?? null}
        item={dialog?.item ?? null}
        categories={categories}
        onClose={() => setDialog(null)}
      />
    </>
  );
}

function SummaryCards({ summary: s }: { summary: InventorySummary }) {
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const cards = [
    { label: 'Products', value: String(s.totalItems), sub: `${s.unitsPurchased} units bought in all` },
    { label: 'Units in stock', value: String(s.unitsOnHand), sub: `${s.unitsSold} sold so far` },
    {
      label: 'Finished',
      value: String(s.outOfStock),
      sub: 'Nothing left anywhere',
      tone: s.outOfStock ? 'text-danger' : '',
    },
    {
      label: 'Running low',
      value: String(s.lowStock),
      sub: 'At or below reorder level',
      tone: s.lowStock ? 'text-warn' : '',
    },
    { label: 'Stock value', value: formatMoney(s.stockValue, currency), sub: 'At cost price' },
    { label: 'Bought this month', value: formatMoney(s.purchasesThisMonth, currency), sub: 'Spent on stock' },
  ];
  return (
    <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6" aria-label="Stock figures">
      {cards.map((card, i) => (
        <motion.li
          key={card.label}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.04, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="min-w-0 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-ink/5"
        >
          <p className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{card.label}</p>
          <p className={cn('mt-3 font-display text-2xl font-semibold tabular-nums break-words sm:text-3xl', card.tone)}>
            {card.value}
          </p>
          <p className="mt-1 text-xs text-muted">{card.sub}</p>
        </motion.li>
      ))}
    </ul>
  );
}

const FILTERS: Record<StatusFilter, { label: string; test: (i: InventoryItem) => boolean }> = {
  all: { label: 'All products', test: () => true },
  low: { label: 'Running low', test: (i) => i.status === 'low' },
  out: { label: 'Finished', test: (i) => i.status === 'out' },
};

function StockList({
  items,
  categories,
  onAction,
}: {
  items: InventoryItem[];
  categories: string[];
  onAction: (action: StockAction, item: InventoryItem) => void;
}) {
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const can = {
    manage: useCan('inventory.manage'),
    purchase: useCan('inventory.purchase'),
    issue: useCan('inventory.issue'),
    adjust: useCan('inventory.adjust'),
  };
  const term = search.trim().toLowerCase();
  const shown = items.filter(
    (i) =>
      FILTERS[status].test(i) &&
      (!category || i.category === category) &&
      (!term || i.name.toLowerCase().includes(term) || i.category.toLowerCase().includes(term)),
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {(Object.keys(FILTERS) as StatusFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
              className={cn(
                'rounded-full px-4 py-2 text-sm font-medium ring-1 transition',
                status === key ? 'bg-deep-800 text-white ring-deep-800' : 'bg-white ring-ink/10 hover:ring-ink/30',
              )}
            >
              {FILTERS[key].label} <span className="opacity-60">{items.filter(FILTERS[key].test).length}</span>
            </button>
          ))}
        </div>
        <label className="relative min-w-48 flex-1 sm:max-w-xs">
          <span className="sr-only">Search products</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
          />
          <Input
            type="search"
            className="pl-10"
            placeholder="Search products…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">Category</span>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-3xl bg-white p-10 text-center text-muted ring-1 ring-ink/5">No products to show.</p>
      ) : (
        <div className="relative overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-ink/5">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-ink/5 text-xs tracking-[0.1em] text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-semibold">Product</th>
                {STOCK_LOCATIONS.map((l) => (
                  <th key={l} className="px-3 py-3 text-right font-semibold">
                    {DEPARTMENT_LABELS[l]}
                  </th>
                ))}
                <th className="px-3 py-3 text-right font-semibold">Total</th>
                <th className="px-3 py-3 text-right font-semibold">Reorder at</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 text-right font-semibold">Value</th>
                <th className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {shown.map((i) => (
                <tr key={i.id} className={i.active ? undefined : 'text-muted'}>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{i.name}</p>
                    <p className="text-xs text-muted">
                      {i.category} · per {i.unit}
                      {i.salePrice > 0 && ` · sells at ${formatMoney(i.salePrice, currency)}`}
                      {!i.active && ' · not in use'}
                    </p>
                  </td>
                  {STOCK_LOCATIONS.map((l) => (
                    <td key={l} className="px-3 py-3 text-right tabular-nums">
                      {i.onHand[l]}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right font-semibold tabular-nums">{i.total}</td>
                  <td className="px-3 py-3 text-right text-muted tabular-nums">{i.reorderLevel}</td>
                  <td className="px-3 py-3">
                    <StockBadge status={i.status} />
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatMoney(i.stockValue, currency)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {can.purchase && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => onAction('purchase', i)}
                          aria-label={`Buy in: ${i.name}`}
                        >
                          Buy in
                        </Button>
                      )}
                      {can.issue && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onAction('issue', i)}
                          aria-label={`Issue: ${i.name}`}
                        >
                          Issue
                        </Button>
                      )}
                      {can.adjust && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onAction('adjust', i)}
                          aria-label={`Adjust: ${i.name}`}
                        >
                          Adjust
                        </Button>
                      )}
                      {can.manage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onAction('item', i)}
                          aria-label={`Edit: ${i.name}`}
                        >
                          Edit
                        </Button>
                      )}
                      {can.manage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger hover:bg-danger/10"
                          onClick={() => onAction('delete', i)}
                          aria-label={`Delete: ${i.name}`}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function StockHistory() {
  const [kind, setKind] = useState<MovementKind | ''>('');
  const movements = useMovements({ kind: kind || undefined, limit: 200 });
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const place = (l: string | null) => (l ? DEPARTMENT_LABELS[l as keyof typeof DEPARTMENT_LABELS] : 'Outside');

  return (
    <Panel
      title="Stock history"
      actions={
        <label>
          <span className="sr-only">Kind of movement</span>
          <Select value={kind} onChange={(e) => setKind(e.target.value as MovementKind | '')}>
            <option value="">Everything</option>
            {MOVEMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {MOVEMENT_LABELS[k]}
              </option>
            ))}
          </Select>
        </label>
      }
    >
      {movements.error && <Alert tone="error">{movements.error.message}</Alert>}
      {movements.isPending ? (
        <Skeleton className="h-40" />
      ) : movements.data?.movements.length === 0 ? (
        <p className="text-sm text-muted">No stock movements yet.</p>
      ) : (
        <ul className="divide-y divide-ink/5" aria-label="Stock movements">
          {movements.data?.movements.map((m) => (
            <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p>
                  <Badge tone={m.kind === 'purchase' ? 'success' : m.kind === 'adjustment' ? 'warn' : 'neutral'}>
                    {MOVEMENT_LABELS[m.kind]}
                  </Badge>{' '}
                  <b>{plural(m.quantity, m.unit)}</b> of {m.itemName}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                  {place(m.from)} <ArrowRight aria-label="to" className="size-3" />{' '}
                  {m.kind === 'sale' ? 'Sold' : place(m.to)}
                  {m.supplier && ` · from ${m.supplier}`}
                  {m.unitCost !== null &&
                    m.kind === 'purchase' &&
                    ` · ${formatMoney(m.unitCost * m.quantity, currency)}`}
                  {m.unitPrice !== null && m.kind === 'sale' && ` · ${formatMoney(m.unitPrice * m.quantity, currency)}`}
                </p>
                {m.note && <p className="mt-1 text-xs text-ink-soft">“{m.note}”</p>}
              </div>
              <p className="text-right text-xs text-muted">
                {formatDate(m.businessDate)}
                {m.createdBy && (
                  <>
                    <br />
                    by {m.createdBy}
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
