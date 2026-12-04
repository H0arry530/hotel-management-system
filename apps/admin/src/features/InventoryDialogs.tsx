// Dialogs for the inventory page: product details, buying stock in, issuing it from the store,
// and adjusting it after a count or a breakage.
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import {
  adjustmentSchema,
  issueSchema,
  itemSchema,
  purchaseSchema,
  STOCK_LOCATIONS,
  DEPARTMENT_LABELS,
  type InventoryItem,
  type ItemRequest,
  type ItemRequestInput,
} from '@grandhaven/shared';
import { formatMoney, plural, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Button, Dialog, Field, Input, Select, Textarea } from '@grandhaven/shared/ui';
import { useAdjust, useDeleteItem, useIssue, usePurchase, useSaveItem } from './queries';

export type StockAction = 'item' | 'purchase' | 'issue' | 'adjust' | 'delete';

interface StockDialogProps {
  action: StockAction | null;
  /** The product acted on; null with action "item" adds a new product. */
  item: InventoryItem | null;
  categories: string[];
  onClose: () => void;
}

const TITLES: Record<StockAction, (item: InventoryItem | null) => string> = {
  item: (item) => (item ? `Edit ${item.name}` : 'Add a product'),
  purchase: (item) => `Buy in ${item?.name ?? ''}`,
  issue: (item) => `Issue ${item?.name ?? ''}`,
  adjust: (item) => `Adjust ${item?.name ?? ''}`,
  delete: (item) => `Delete ${item?.name ?? ''}?`,
};

export function StockDialog({ action, item, categories, onClose }: StockDialogProps) {
  const description =
    item && action !== 'item' && action !== 'delete'
      ? `In stock: store ${item.onHand.store}, bar ${item.onHand.bar}, restaurant ${item.onHand.restaurant} (${plural(item.total, item.unit)} in all)`
      : undefined;
  return (
    <Dialog
      open={action !== null}
      onClose={onClose}
      title={action ? TITLES[action](item) : ''}
      description={description}
    >
      {action === 'item' && <ItemForm key={item?.id ?? 'new'} item={item} categories={categories} onDone={onClose} />}
      {action === 'purchase' && item && <PurchaseForm key={item.id} item={item} onDone={onClose} />}
      {action === 'issue' && item && <IssueForm key={item.id} item={item} onDone={onClose} />}
      {action === 'adjust' && item && <AdjustForm key={item.id} item={item} onDone={onClose} />}
      {action === 'delete' && item && <DeleteItem key={item.id} item={item} onDone={onClose} />}
    </Dialog>
  );
}

function Actions({ pending, label, onCancel }: { pending: boolean; label: string; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" onClick={onCancel}>
        Close
      </Button>
      <Button type="submit" loading={pending}>
        {label}
      </Button>
    </div>
  );
}

function ItemForm({
  item,
  categories,
  onDone,
}: {
  item: InventoryItem | null;
  categories: string[];
  onDone: () => void;
}) {
  // React Hook Form and the React Compiler's memoization don't mix in forms (see LoginPage).
  'use no memo';
  const save = useSaveItem();
  const form = useForm<ItemRequestInput, unknown, ItemRequest>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      name: item?.name ?? '',
      category: item?.category ?? '',
      unit: item?.unit ?? '',
      reorderLevel: item?.reorderLevel ?? 0,
      costPrice: item?.costPrice ?? 0,
      salePrice: item?.salePrice ?? 0,
      active: item?.active ?? true,
    },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => save.mutate({ id: item?.id ?? null, body }, { onSuccess: onDone }))}
    >
      {save.error && <Alert tone="error">{save.error.message}</Alert>}
      <Field label="Name" error={errors.name?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            data-autofocus
            {...form.register('name')}
          />
        )}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Category" hint="e.g. Drinks, Kitchen, Toiletries" error={errors.category?.message}>
          {({ id, describedBy, invalid }) => (
            <>
              <Input
                id={id}
                list="item-categories"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...form.register('category')}
              />
              <datalist id="item-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label="Unit" hint="e.g. bottle, crate, kg" error={errors.unit?.message}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('unit')} />
          )}
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Reorder level" hint="Low at or below this" error={errors.reorderLevel?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('reorderLevel')}
            />
          )}
        </Field>
        <Field label="Cost price" error={errors.costPrice?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('costPrice')}
            />
          )}
        </Field>
        <Field label="Selling price" error={errors.salePrice?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('salePrice')}
            />
          )}
        </Field>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-4 accent-forest-800" {...form.register('active')} />
        In use (shown for buying, issuing and sales)
      </label>
      <Actions pending={save.isPending} label={item ? 'Save product' : 'Add product'} onCancel={onDone} />
    </form>
  );
}

const purchaseForm = purchaseSchema.omit({ itemId: true });
type PurchaseInput = z.input<typeof purchaseForm>;
type PurchaseOutput = z.output<typeof purchaseForm>;

function PurchaseForm({ item, onDone }: { item: InventoryItem; onDone: () => void }) {
  'use no memo';
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const purchase = usePurchase();
  const form = useForm<PurchaseInput, unknown, PurchaseOutput>({
    resolver: zodResolver(purchaseForm),
    defaultValues: { quantity: '', unitCost: item.costPrice, supplier: '', note: '' },
  });
  const { errors } = form.formState;
  const [quantity, unitCost] = useWatch({ control: form.control, name: ['quantity', 'unitCost'] });
  const total = Number(quantity) * Number(unitCost);
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => purchase.mutate({ ...body, itemId: item.id }, { onSuccess: onDone }))}
    >
      {purchase.error && <Alert tone="error">{purchase.error.message}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={`Quantity (${item.unit}s)`} error={errors.quantity?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              data-autofocus
              {...form.register('quantity')}
            />
          )}
        </Field>
        <Field label={`Cost per ${item.unit}`} error={errors.unitCost?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('unitCost')}
            />
          )}
        </Field>
      </div>
      <Field label="Supplier" error={errors.supplier?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('supplier')} />
        )}
      </Field>
      <Field label="Note" hint="Optional, e.g. invoice number" error={errors.note?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('note')} />
        )}
      </Field>
      {total > 0 && (
        <p className="text-sm text-muted">
          Total cost: <b className="text-ink">{formatMoney(total, currency)}</b>. The stock goes into the store.
        </p>
      )}
      <Actions pending={purchase.isPending} label="Record purchase" onCancel={onDone} />
    </form>
  );
}

const issueForm = issueSchema.omit({ itemId: true });
type IssueInput = z.input<typeof issueForm>;
type IssueOutput = z.output<typeof issueForm>;

function IssueForm({ item, onDone }: { item: InventoryItem; onDone: () => void }) {
  'use no memo';
  const issue = useIssue();
  const form = useForm<IssueInput, unknown, IssueOutput>({
    resolver: zodResolver(issueForm),
    defaultValues: { quantity: '', to: 'bar', note: '' },
  });
  const { errors } = form.formState;
  const quantity = Number(useWatch({ control: form.control, name: 'quantity' }));
  const tooMany = quantity > item.onHand.store;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => issue.mutate({ ...body, itemId: item.id }, { onSuccess: onDone }))}
    >
      {issue.error && <Alert tone="error">{issue.error.message}</Alert>}
      {item.onHand.store === 0 && <Alert tone="error">There is none of this in the store to issue.</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={`Quantity (${item.unit}s)`}
          hint={`${item.onHand.store} in the store`}
          error={errors.quantity?.message ?? (tooMany ? `Only ${item.onHand.store} in the store.` : undefined)}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              max={item.onHand.store}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              data-autofocus
              {...form.register('quantity')}
            />
          )}
        </Field>
        <Field label="Issue to" error={errors.to?.message}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('to')}>
              <option value="bar">Bar</option>
              <option value="restaurant">Restaurant</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Note" hint="Optional, e.g. requisition number" error={errors.note?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('note')} />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={issue.isPending} disabled={tooMany || item.onHand.store === 0}>
          Issue stock
        </Button>
      </div>
    </form>
  );
}

const adjustForm = adjustmentSchema.omit({ itemId: true });
type AdjustInput = z.input<typeof adjustForm>;
type AdjustOutput = z.output<typeof adjustForm>;

function AdjustForm({ item, onDone }: { item: InventoryItem; onDone: () => void }) {
  'use no memo';
  const adjust = useAdjust();
  const form = useForm<AdjustInput, unknown, AdjustOutput>({
    resolver: zodResolver(adjustForm),
    defaultValues: { location: 'store', quantity: '', reason: '' },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => adjust.mutate({ ...body, itemId: item.id }, { onSuccess: onDone }))}
    >
      {adjust.error && <Alert tone="error">{adjust.error.message}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Location" error={errors.location?.message}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('location')}>
              {STOCK_LOCATIONS.map((l) => (
                <option key={l} value={l}>
                  {DEPARTMENT_LABELS[l]} ({item.onHand[l]})
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Change" hint="Minus for losses, e.g. -2" error={errors.quantity?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              data-autofocus
              {...form.register('quantity')}
            />
          )}
        </Field>
      </div>
      <Field label="Reason" error={errors.reason?.message}>
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            rows={2}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('reason')}
          />
        )}
      </Field>
      <Actions pending={adjust.isPending} label="Save adjustment" onCancel={onDone} />
    </form>
  );
}

/** Units have moved in or out at some point, so the product's records must stay. */
const hasStockHistory = (i: InventoryItem) => i.purchased > 0 || i.issued > 0 || i.sold > 0 || i.adjusted !== 0;

/**
 * Deletes a product added by mistake. A product with stock history can't be deleted (the
 * auditor needs its records); it can be switched off instead, which hides it from the lists.
 */
function DeleteItem({ item, onDone }: { item: InventoryItem; onDone: () => void }) {
  const remove = useDeleteItem();
  const save = useSaveItem();
  const error = remove.error ?? save.error;

  if (hasStockHistory(item)) {
    return (
      <div className="flex flex-col gap-5">
        <Alert>
          {item.name} has stock history ({plural(item.purchased, item.unit)} bought in), so it can&apos;t be deleted:
          those records stay for auditing.{' '}
          {item.active ? 'Switch it off instead to hide it from sales and stock lists.' : 'It is already switched off.'}
        </Alert>
        {error && <Alert tone="error">{error.message}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onDone}>
            Close
          </Button>
          {item.active && (
            <Button
              loading={save.isPending}
              onClick={() =>
                save.mutate(
                  {
                    id: item.id,
                    body: {
                      name: item.name,
                      category: item.category,
                      unit: item.unit,
                      reorderLevel: item.reorderLevel,
                      costPrice: item.costPrice,
                      salePrice: item.salePrice,
                      active: false,
                    },
                  },
                  { onSuccess: onDone },
                )
              }
            >
              Switch it off
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-ink-soft">
        {item.name} has never been bought in, issued or sold, so deleting it removes nothing else. This can&apos;t be
        undone.
      </p>
      {error && <Alert tone="error">{error.message}</Alert>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Keep it
        </Button>
        <Button
          variant="danger"
          loading={remove.isPending}
          onClick={() => remove.mutate(item.id, { onSuccess: onDone })}
        >
          Delete product
        </Button>
      </div>
    </div>
  );
}
