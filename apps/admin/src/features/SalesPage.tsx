import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  DEPARTMENT_LABELS,
  departmentsFor,
  SALES_DEPARTMENTS,
  todayIn,
  type InventoryItem,
  type SalesDepartment,
} from '@grandhaven/shared';
import { formatMoney, formatTimestamp, plural, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Button, Field, Input, Select, Skeleton } from '@grandhaven/shared/ui';
import { PageHeader, Panel } from './PageHeader';
import { useCan, useInventory, useRecordSale, useSales, useStaff } from './queries';

export default function SalesPage() {
  const staff = useStaff();
  const config = useSiteConfig();
  const today = todayIn(config?.hotel.timezone ?? 'Africa/Lagos');
  const departments = departmentsFor(staff?.role, SALES_DEPARTMENTS);
  const [department, setDepartment] = useState<SalesDepartment | ''>('');
  const current = department || departments[0];
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const canRecord = useCan('sales.record');

  if (!current) {
    return <Alert tone="error">Your role is not linked to a department that sells.</Alert>;
  }

  return (
    <>
      <PageHeader
        eyebrow={DEPARTMENT_LABELS[current]}
        title="Sales"
        actions={
          departments.length > 1 && (
            <label>
              <span className="sr-only">Department</span>
              <Select value={current} onChange={(e) => setDepartment(e.target.value as SalesDepartment)}>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {DEPARTMENT_LABELS[d]}
                  </option>
                ))}
              </Select>
            </label>
          )
        }
      />
      <div className="grid gap-8 xl:grid-cols-[380px_1fr]">
        {canRecord && (
          <Panel title="Record a sale" className="self-start">
            <SaleForm key={current} department={current} />
          </Panel>
        )}
        <Panel
          title={from === to ? `Sales on ${from === today ? 'today' : from}` : `Sales ${from} to ${to}`}
          actions={
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-2">
                From
                <Input
                  type="date"
                  className="h-9 w-auto"
                  value={from}
                  max={to}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label className="flex items-center gap-2">
                To
                <Input
                  type="date"
                  className="h-9 w-auto"
                  value={to}
                  min={from}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </div>
          }
        >
          <SalesList department={current} from={from} to={to} />
        </Panel>
      </div>
    </>
  );
}

const saleForm = z
  .object({
    itemId: z.string(),
    description: z.string().trim().max(120),
    quantity: z.coerce
      .number({ error: 'Quantity must be at least 1.' })
      .int('Quantity must be at least 1.')
      .min(1, 'Quantity must be at least 1.'),
    unitPrice: z.coerce
      .number({ error: 'Price must be 0 or more.' })
      .int('Price must be 0 or more.')
      .min(0, 'Price must be 0 or more.'),
  })
  .refine((v) => v.itemId !== '' || v.description.length > 0, {
    message: 'Choose a product, or describe what was sold.',
    path: ['description'],
  });
type SaleInput = z.input<typeof saleForm>;
type SaleOutput = z.output<typeof saleForm>;

function SaleForm({ department }: { department: SalesDepartment }) {
  // React Hook Form and the React Compiler's memoization don't mix in forms (see LoginPage).
  'use no memo';
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const inventory = useInventory();
  const record = useRecordSale();
  const items = (inventory.data?.items ?? []).filter((i) => i.active && i.salePrice > 0);
  const form = useForm<SaleInput, unknown, SaleOutput>({
    resolver: zodResolver(saleForm),
    defaultValues: { itemId: '', description: '', quantity: 1, unitPrice: '' },
  });
  const { errors } = form.formState;
  const [itemId, quantity, unitPrice] = useWatch({ control: form.control, name: ['itemId', 'quantity', 'unitPrice'] });
  const item: InventoryItem | undefined = items.find((i) => String(i.id) === itemId);
  const available = item?.onHand[department] ?? null;
  const total = Number(quantity) * Number(unitPrice);
  const tooMany = available !== null && Number(quantity) > available;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit(({ itemId: chosen, description, quantity: qty, unitPrice: price }) =>
        record.mutate(
          {
            department,
            ...(chosen ? { itemId: Number(chosen) } : {}),
            description: chosen ? '' : description,
            quantity: qty,
            unitPrice: price,
          },
          { onSuccess: () => form.reset({ itemId: '', description: '', quantity: 1, unitPrice: '' }) },
        ),
      )}
    >
      {record.error && <Alert tone="error">{record.error.message}</Alert>}
      {record.isSuccess && <Alert tone="success">Sale recorded.</Alert>}
      <Field
        label="Product"
        hint={
          available !== null
            ? `${plural(available, item!.unit)} left in the ${DEPARTMENT_LABELS[department].toLowerCase()}`
            : 'Or leave empty for something not in stock, like a meal'
        }
        error={tooMany ? `Only ${available} left here. Ask the store to issue more.` : undefined}
      >
        {({ id, describedBy, invalid }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('itemId', {
              onChange: (e: { target: { value: string } }) => {
                const picked = items.find((i) => String(i.id) === e.target.value);
                if (picked) form.setValue('unitPrice', picked.salePrice);
              },
            })}
          >
            <option value="">Not from stock (describe it)</option>
            {items.map((i) => (
              <option key={i.id} value={i.id} disabled={i.onHand[department] === 0}>
                {i.name} ({i.onHand[department]} left)
              </option>
            ))}
          </Select>
        )}
      </Field>
      {!item && (
        <Field label="What was sold" error={errors.description?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              placeholder="e.g. Jollof rice and chicken"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('description')}
            />
          )}
        </Field>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Quantity" error={errors.quantity?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('quantity')}
            />
          )}
        </Field>
        <Field label="Price each" error={errors.unitPrice?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('unitPrice')}
            />
          )}
        </Field>
      </div>
      {total > 0 && (
        <p className="text-sm text-muted">
          Total: <b className="text-ink">{formatMoney(total, currency)}</b>
        </p>
      )}
      <Button type="submit" loading={record.isPending} disabled={tooMany}>
        Record sale
      </Button>
    </form>
  );
}

function SalesList({ department, from, to }: { department: SalesDepartment; from: string; to: string }) {
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const sales = useSales({ department, from, to });
  if (sales.isPending) return <Skeleton className="h-40" />;
  if (sales.error) return <Alert tone="error">{sales.error.message}</Alert>;
  const list = sales.data.sales;
  if (list.length === 0) return <p className="text-sm text-muted">No sales recorded for these dates.</p>;
  const total = list.reduce((sum, s) => sum + s.total, 0);
  return (
    <>
      <ul className="divide-y divide-ink/5" aria-label="Sales">
        {list.map((s) => (
          <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-semibold">{s.description}</p>
              <p className="text-xs text-muted">
                {s.quantity} × {formatMoney(s.unitPrice, currency)}
                {!s.itemId && ' · not from stock'} · {formatTimestamp(s.createdAt)}
                {s.recordedBy && ` · ${s.recordedBy}`}
              </p>
            </div>
            <p className="font-semibold tabular-nums">{formatMoney(s.total, currency)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex justify-between border-t border-ink/10 pt-4 font-semibold">
        <span>Total ({plural(list.length, 'sale')})</span>
        <span className="tabular-nums">{formatMoney(total, currency)}</span>
      </p>
    </>
  );
}
