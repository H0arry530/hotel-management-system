import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import {
  DEPARTMENT_LABELS,
  departmentsFor,
  REMITTANCE_METHOD_LABELS,
  REMITTANCE_METHODS,
  REMITTANCE_STATUS_LABELS,
  REMITTANCE_STATUSES,
  REMITTING_DEPARTMENTS,
  remittanceEditSchema,
  remittanceSchema,
  todayIn,
  type Remittance,
  type RemittanceStatus,
  type RemittingDepartment,
} from '@grandhaven/shared';
import { formatDate, formatMoney, formatTimestamp, useSiteConfig } from '@grandhaven/shared/client';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  Field,
  Input,
  Select,
  Skeleton,
  Textarea,
  type Tone,
} from '@grandhaven/shared/ui';
import { PageHeader, Panel } from './PageHeader';
import {
  useCan,
  useEditRemittance,
  useRemittances,
  useReviewRemittance,
  useStaff,
  useSubmitRemittance,
} from './queries';

const STATUS_TONES: Record<RemittanceStatus, Tone> = { pending: 'warn', confirmed: 'success', disputed: 'danger' };

export default function RemittancesPage() {
  const staff = useStaff();
  const canSubmit = useCan('remittances.submit');
  const canReview = useCan('remittances.review');
  const visible = departmentsFor(staff?.role, REMITTING_DEPARTMENTS);
  const [department, setDepartment] = useState<RemittingDepartment | ''>(visible.length === 1 ? visible[0]! : '');
  const [status, setStatus] = useState<RemittanceStatus | ''>(canReview ? 'pending' : '');

  return (
    <>
      <PageHeader eyebrow="Money handed in" title="Remittances" />
      <div className="grid gap-8 xl:grid-cols-[380px_1fr]">
        {canSubmit && (
          <Panel title="Hand in takings" className="self-start">
            <SubmitForm />
          </Panel>
        )}
        <Panel
          title="Remittances"
          className={canSubmit ? undefined : 'xl:col-span-2'}
          actions={
            <div className="flex flex-wrap gap-2">
              {visible.length > 1 && (
                <label>
                  <span className="sr-only">Department</span>
                  <Select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as RemittingDepartment | '')}
                  >
                    <option value="">All departments</option>
                    {visible.map((d) => (
                      <option key={d} value={d}>
                        {DEPARTMENT_LABELS[d]}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
              <label>
                <span className="sr-only">Status</span>
                <Select value={status} onChange={(e) => setStatus(e.target.value as RemittanceStatus | '')}>
                  <option value="">Any status</option>
                  {REMITTANCE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {REMITTANCE_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          }
        >
          <RemittanceList department={department || undefined} status={status || undefined} canReview={canReview} />
        </Panel>
      </div>
    </>
  );
}

type SubmitInput = z.input<typeof remittanceSchema>;
type SubmitOutput = z.output<typeof remittanceSchema>;

function SubmitForm() {
  // React Hook Form and the React Compiler's memoization don't mix in forms (see LoginPage).
  'use no memo';
  const staff = useStaff();
  const config = useSiteConfig();
  const today = todayIn(config?.hotel.timezone ?? 'Africa/Lagos');
  const departments = departmentsFor(staff?.role, REMITTING_DEPARTMENTS);
  const submit = useSubmitRemittance();
  const defaults: SubmitInput = {
    department: departments[0] ?? 'reception',
    businessDate: today,
    amount: '',
    method: 'cash',
    note: '',
  };
  const form = useForm<SubmitInput, unknown, SubmitOutput>({
    resolver: zodResolver(remittanceSchema),
    defaultValues: defaults,
  });
  const { errors } = form.formState;

  if (departments.length === 0) return <p className="text-sm text-muted">Your role does not hand in takings.</p>;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => submit.mutate(body, { onSuccess: () => form.reset(defaults) }))}
    >
      {submit.error && <Alert tone="error">{submit.error.message}</Alert>}
      {submit.isSuccess && <Alert tone="success">Handed in. An auditor or manager will check it.</Alert>}
      {departments.length > 1 && (
        <Field label="Department" error={errors.department?.message}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('department')}>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {DEPARTMENT_LABELS[d]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="For the day" error={errors.businessDate?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="date"
            max={today}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('businessDate')}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Amount" error={errors.amount?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('amount')}
            />
          )}
        </Field>
        <Field label="Paid in by" error={errors.method?.message}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('method')}>
              {REMITTANCE_METHODS.map((m) => (
                <option key={m} value={m}>
                  {REMITTANCE_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Note" hint="Optional, e.g. teller number" error={errors.note?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('note')} />
        )}
      </Field>
      <Button type="submit" loading={submit.isPending}>
        Hand in
      </Button>
    </form>
  );
}

function RemittanceList({
  department,
  status,
  canReview,
}: {
  department?: RemittingDepartment;
  status?: RemittanceStatus;
  canReview: boolean;
}) {
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const remittances = useRemittances({ department, status });
  const review = useReviewRemittance();
  const staff = useStaff();
  const canSubmit = useCan('remittances.submit');
  const [querying, setQuerying] = useState<Remittance | null>(null);
  const [editing, setEditing] = useState<Remittance | null>(null);
  // Whoever handed it in (or a manager) can correct it until it is confirmed.
  const canEdit = (r: Remittance) =>
    canSubmit && r.status !== 'confirmed' && (staff?.role === 'manager' || r.submittedById === staff?.id);

  if (remittances.isPending) return <Skeleton className="h-40" />;
  if (remittances.error) return <Alert tone="error">{remittances.error.message}</Alert>;
  const list = remittances.data.remittances;
  if (list.length === 0) return <p className="text-sm text-muted">No remittances to show.</p>;
  const total = list.reduce((sum, r) => sum + r.amount, 0);

  return (
    <>
      {review.error && !querying && (
        <Alert tone="error" className="mb-4">
          {review.error.message}
        </Alert>
      )}
      <ul className="divide-y divide-ink/5" aria-label="Remittances">
        {list.map((r) => {
          const what = `${DEPARTMENT_LABELS[r.department]} ${formatMoney(r.amount, currency)} for ${formatDate(r.businessDate)}`;
          return (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-4 text-sm">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <b>{DEPARTMENT_LABELS[r.department]}</b>
                  <span className="font-semibold tabular-nums">{formatMoney(r.amount, currency)}</span>
                  <Badge tone={STATUS_TONES[r.status]}>{REMITTANCE_STATUS_LABELS[r.status]}</Badge>
                </p>
                <p className="mt-1 text-xs text-muted">
                  For {formatDate(r.businessDate)} · {REMITTANCE_METHOD_LABELS[r.method]}
                  {r.submittedBy && ` · handed in by ${r.submittedBy}`} · {formatTimestamp(r.submittedAt)}
                </p>
                {r.note && <p className="mt-1 text-xs text-ink-soft">“{r.note}”</p>}
                {r.editedBy && r.editedAt && (
                  <p className="mt-1 text-xs text-warn">
                    Edited by {r.editedBy} · {formatTimestamp(r.editedAt)}
                    {r.originalAmount !== null && ` · first handed in as ${formatMoney(r.originalAmount, currency)}`}
                  </p>
                )}
                {r.reviewedBy && (
                  <p
                    className={
                      r.status === 'disputed' ? 'mt-1 text-xs font-semibold text-danger' : 'mt-1 text-xs text-muted'
                    }
                  >
                    {r.status === 'confirmed' ? 'Checked' : 'Queried'} by {r.reviewedBy}
                    {r.reviewNote && `: ${r.reviewNote}`}
                    {r.status === 'pending' && ' (corrected since)'}
                  </p>
                )}
              </div>
              {(canEdit(r) || (canReview && r.status !== 'confirmed')) && (
                <div className="flex gap-2">
                  {canEdit(r) && (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(r)} aria-label={`Edit: ${what}`}>
                      Edit
                    </Button>
                  )}
                  {canReview && r.status !== 'confirmed' && r.submittedById !== staff?.id && (
                    <Button
                      size="sm"
                      loading={
                        review.isPending &&
                        review.variables?.id === r.id &&
                        review.variables.body.status === 'confirmed'
                      }
                      onClick={() => review.mutate({ id: r.id, body: { status: 'confirmed' } })}
                      aria-label={`Confirm: ${what}`}
                    >
                      Confirm
                    </Button>
                  )}
                  {canReview && r.status === 'pending' && r.submittedById !== staff?.id && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        review.reset();
                        setQuerying(r);
                      }}
                      aria-label={`Query: ${what}`}
                    >
                      Query
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 flex justify-between border-t border-ink/10 pt-4 font-semibold">
        <span>Total shown</span>
        <span className="tabular-nums">{formatMoney(total, currency)}</span>
      </p>
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit remittance"
        description={
          editing
            ? `${DEPARTMENT_LABELS[editing.department]} · handed in by ${editing.submittedBy ?? 'unknown'}. It will need checking again.`
            : undefined
        }
      >
        {editing && <EditForm key={editing.id} remittance={editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog
        open={querying !== null}
        onClose={() => setQuerying(null)}
        title="Query this remittance"
        description={
          querying
            ? `${DEPARTMENT_LABELS[querying.department]} · ${formatMoney(querying.amount, currency)} for ${formatDate(querying.businessDate)}`
            : undefined
        }
      >
        {querying && (
          <QueryForm
            pending={review.isPending}
            error={review.error?.message}
            onCancel={() => setQuerying(null)}
            onSubmit={(note) =>
              review.mutate(
                { id: querying.id, body: { status: 'disputed', reviewNote: note } },
                { onSuccess: () => setQuerying(null) },
              )
            }
          />
        )}
      </Dialog>
    </>
  );
}

function QueryForm({
  pending,
  error,
  onCancel,
  onSubmit,
}: {
  pending: boolean;
  error: string | undefined;
  onCancel: () => void;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const missing = note.trim().length < 3;
  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!missing) onSubmit(note.trim());
      }}
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field
        label="What is wrong?"
        error={tried && missing ? 'Say what is wrong, e.g. "₦5,000 short of sales".' : undefined}
      >
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            data-autofocus
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Close
        </Button>
        <Button type="submit" variant="danger" loading={pending}>
          Query remittance
        </Button>
      </div>
    </form>
  );
}

type EditInput = z.input<typeof remittanceEditSchema>;
type EditOutput = z.output<typeof remittanceEditSchema>;

function EditForm({ remittance, onDone }: { remittance: Remittance; onDone: () => void }) {
  'use no memo';
  const config = useSiteConfig();
  const today = todayIn(config?.hotel.timezone ?? 'Africa/Lagos');
  const save = useEditRemittance();
  const form = useForm<EditInput, unknown, EditOutput>({
    resolver: zodResolver(remittanceEditSchema),
    defaultValues: {
      businessDate: remittance.businessDate,
      amount: remittance.amount,
      method: remittance.method,
      note: remittance.note,
    },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => save.mutate({ id: remittance.id, body }, { onSuccess: onDone }))}
    >
      {save.error && <Alert tone="error">{save.error.message}</Alert>}
      <Field label="For the day" error={errors.businessDate?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="date"
            max={today}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('businessDate')}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Amount" error={errors.amount?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('amount')}
            />
          )}
        </Field>
        <Field label="Paid in by" error={errors.method?.message}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('method')}>
              {REMITTANCE_METHODS.map((m) => (
                <option key={m} value={m}>
                  {REMITTANCE_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Note" hint="Say what changed, e.g. miscounted" error={errors.note?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('note')} />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
