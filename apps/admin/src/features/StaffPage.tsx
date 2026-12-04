import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  STAFF_ROLE_DESCRIPTIONS,
  STAFF_ROLE_LABELS,
  STAFF_ROLES,
  staffCreateSchema,
  type StaffCreateRequest,
  type StaffCreateRequestInput,
  type StaffMember,
  type StaffRole,
} from '@grandhaven/shared';
import { formatTimestamp } from '@grandhaven/shared/client';
import { Alert, Badge, Button, Dialog, Field, Input, Select, Skeleton } from '@grandhaven/shared/ui';
import { PageHeader } from './PageHeader';
import { useCreateStaff, useStaff, useStaffList, useUpdateStaff } from './queries';

type Editing = { member: StaffMember | null } | null;

export default function StaffPage() {
  const staff = useStaffList();
  const me = useStaff();
  const [editing, setEditing] = useState<Editing>(null);

  return (
    <>
      <PageHeader
        eyebrow="Team"
        title="Staff"
        actions={
          <Button onClick={() => setEditing({ member: null })}>
            <Plus className="size-4" /> Add staff
          </Button>
        }
      />
      <ul className="mb-8 grid gap-3 sm:grid-cols-3" aria-label="What each role can do">
        {STAFF_ROLES.map((role) => (
          <li key={role} className="rounded-2xl bg-white p-4 text-sm ring-1 ring-ink/5">
            <p className="font-semibold">{STAFF_ROLE_LABELS[role]}</p>
            <p className="mt-1 text-xs text-muted">{STAFF_ROLE_DESCRIPTIONS[role]}</p>
          </li>
        ))}
      </ul>
      {staff.error && <Alert tone="error">{staff.error.message}</Alert>}
      {staff.isPending ? (
        <Skeleton className="h-48" />
      ) : (
        staff.data && (
          <div className="relative overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-ink/5">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-ink/5 text-xs tracking-[0.1em] text-muted uppercase">
                <tr>
                  <th className="px-5 py-4 font-semibold">Name</th>
                  <th className="px-5 py-4 font-semibold">Role</th>
                  <th className="px-5 py-4 font-semibold">Last login</th>
                  <th className="px-5 py-4 font-semibold">Account</th>
                  <th className="px-5 py-4">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5">
                {staff.data.staff.map((s) => (
                  <tr key={s.id} className={s.active ? undefined : 'text-muted'}>
                    <td className="px-5 py-4">
                      <p className="font-semibold">
                        {s.name}
                        {s.id === me?.id && <span className="font-normal text-muted"> (you)</span>}
                      </p>
                      <p className="text-xs text-muted">{s.email}</p>
                    </td>
                    <td className="px-5 py-4">
                      <Badge tone={s.role === 'manager' ? 'brass' : 'neutral'}>{STAFF_ROLE_LABELS[s.role]}</Badge>
                    </td>
                    <td className="px-5 py-4 text-xs">{s.lastLoginAt ? formatTimestamp(s.lastLoginAt) : 'Never'}</td>
                    <td className="px-5 py-4">
                      {s.active ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Switched off</Badge>}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing({ member: s })}
                        aria-label={`Edit ${s.name}`}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.member ? `Edit ${editing.member.name}` : 'Add a staff member'}
      >
        {editing &&
          (editing.member ? (
            <EditStaffForm
              key={editing.member.id}
              member={editing.member}
              isMe={editing.member.id === me?.id}
              onDone={() => setEditing(null)}
            />
          ) : (
            <NewStaffForm onDone={() => setEditing(null)} />
          ))}
      </Dialog>
    </>
  );
}

function RoleSelect(props: ComponentProps<typeof Select>) {
  return (
    <Select {...props}>
      {STAFF_ROLES.map((r) => (
        <option key={r} value={r}>
          {STAFF_ROLE_LABELS[r]}
        </option>
      ))}
    </Select>
  );
}

function NewStaffForm({ onDone }: { onDone: () => void }) {
  // React Hook Form and the React Compiler's memoization don't mix in forms (see LoginPage).
  'use no memo';
  const create = useCreateStaff();
  const form = useForm<StaffCreateRequestInput, unknown, StaffCreateRequest>({
    resolver: zodResolver(staffCreateSchema),
    defaultValues: { name: '', email: '', role: 'reception', password: '' },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => create.mutate(body, { onSuccess: onDone }))}
    >
      {create.error && <Alert tone="error">{create.error.message}</Alert>}
      <Field label="Full name" error={errors.name?.message}>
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
      <Field label="Email (used to log in)" error={errors.email?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="email"
            autoComplete="off"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('email')}
          />
        )}
      </Field>
      <Field label="Role" error={errors.role?.message}>
        {({ id, describedBy, invalid }) => (
          <RoleSelect id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('role')} />
        )}
      </Field>
      <Field
        label="Password"
        hint="At least 8 characters. Share it with them privately."
        error={errors.password?.message}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('password')}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={create.isPending}>
          Add staff member
        </Button>
      </div>
    </form>
  );
}

const editSchema = z.object({
  name: z.string().trim().min(1, 'Please enter a name.').max(120),
  role: z.enum(STAFF_ROLES),
  active: z.boolean(),
  password: z.union([z.literal(''), z.string().min(8, 'Password must be at least 8 characters.').max(200)]),
});
type EditValues = z.infer<typeof editSchema>;

function EditStaffForm({ member, isMe, onDone }: { member: StaffMember; isMe: boolean; onDone: () => void }) {
  'use no memo';
  const update = useUpdateStaff();
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: member.name, role: member.role, active: member.active, password: '' },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit(({ password, ...rest }) =>
        update.mutate(
          { id: member.id, body: { ...rest, role: rest.role as StaffRole, password: password || undefined } },
          { onSuccess: onDone },
        ),
      )}
    >
      {update.error && <Alert tone="error">{update.error.message}</Alert>}
      <p className="text-sm text-muted">{member.email}</p>
      <Field label="Full name" error={errors.name?.message}>
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('name')} />
        )}
      </Field>
      <Field label="Role" hint={isMe ? "You can't change your own role." : undefined}>
        {({ id, describedBy }) => (
          <RoleSelect id={id} aria-describedby={describedBy} disabled={isMe} {...form.register('role')} />
        )}
      </Field>
      <Field label="New password" hint="Leave empty to keep the current one." error={errors.password?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('password')}
          />
        )}
      </Field>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-4 accent-forest-800" disabled={isMe} {...form.register('active')} />
        Account active (switch off to stop them logging in)
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={update.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}
