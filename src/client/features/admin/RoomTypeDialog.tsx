import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { roomTypeSchema, type RoomTypeRequest } from '../../../shared/schemas';
import type { RoomType } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { useSaveRoomType } from './api';

/**
 * The shared room type rules, with amenities typed as one comma-separated line.
 * (Same limits as roomTypeSchema; the server validates again.)
 */
const formSchema = z.object({
  ...roomTypeSchema.shape,
  amenities: z
    .string()
    .transform((text) =>
      text
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
    )
    .pipe(
      z.array(z.string().max(60, 'Each amenity must be under 60 characters.')).max(20, 'Add at most 20 amenities.'),
    ),
});
type FormInput = z.input<typeof formSchema>;

function toForm(room: RoomType | null): FormInput {
  return {
    name: room?.name ?? '',
    description: room?.description ?? '',
    pricePerNight: room?.pricePerNight ?? '',
    capacity: room?.capacity ?? 2,
    totalRooms: room?.totalRooms ?? 1,
    imageUrl: room?.imageUrl ?? '',
    amenities: room?.amenities.join(', ') ?? '',
    active: room?.active ?? true,
  };
}

interface RoomTypeDialogProps {
  open: boolean;
  /** The room type to edit, or null to add a new one. */
  room: RoomType | null;
  onClose: () => void;
}

export function RoomTypeDialog({ open, room, onClose }: RoomTypeDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={room ? `Edit ${room.name}` : 'New room type'} className="sm:max-w-2xl">
      {/* Keyed so the form starts fresh for each room. */}
      <RoomTypeForm key={room?.id ?? 'new'} room={room} onDone={onClose} />
    </Dialog>
  );
}

function RoomTypeForm({ room, onDone }: { room: RoomType | null; onDone: () => void }) {
  // React Hook Form re-registers inputs on render after reset(); the React Compiler's
  // memoization would skip that, so this form component opts out of it.
  'use no memo';
  const save = useSaveRoomType();
  const form = useForm<FormInput, unknown, RoomTypeRequest>({
    resolver: zodResolver(formSchema),
    defaultValues: toForm(room),
  });
  const { errors } = form.formState;
  const imageUrl = useWatch({ control: form.control, name: 'imageUrl' });

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => save.mutate({ id: room?.id ?? null, body }, { onSuccess: onDone }))}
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
      <Field label="Description" error={errors.description?.message}>
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            rows={3}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...form.register('description')}
          />
        )}
      </Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Price per night" error={errors.pricePerNight?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('pricePerNight')}
            />
          )}
        </Field>
        <Field label="Guests per room" error={errors.capacity?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('capacity')}
            />
          )}
        </Field>
        <Field label="Number of rooms" error={errors.totalRooms?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('totalRooms')}
            />
          )}
        </Field>
      </div>
      <Field
        label="Amenities"
        hint="Separate with commas, e.g. King bed, Free Wi-Fi, Breakfast"
        error={errors.amenities?.message}
      >
        {({ id, describedBy, invalid }) => (
          <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('amenities')} />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Image URL" error={errors.imageUrl?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="url"
              placeholder="https://…"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('imageUrl')}
            />
          )}
        </Field>
        {imageUrl && /^(https?:\/\/|\/[^/])/i.test(imageUrl) && (
          <img src={imageUrl} alt="Preview" className="h-16 w-24 rounded-xl object-cover ring-1 ring-ink/10" />
        )}
      </div>
      <label className="flex items-center gap-3 text-sm font-medium">
        <input type="checkbox" className="size-5 accent-forest-700" {...form.register('active')} />
        Show this room type on the website
      </label>
      <div className="flex justify-end gap-2 border-t border-ink/5 pt-5">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}
