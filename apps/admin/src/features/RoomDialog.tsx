import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { roomSchema, type AdminRoomType, type Room, type RoomRequest, type RoomRequestInput } from '@grandhaven/shared';
import { Alert, Button, Dialog, Field, Input, Select } from '@grandhaven/shared/ui';
import { useSaveRoom } from './queries';

interface RoomDialogProps {
  open: boolean;
  /** The room to edit, or null to add one. */
  room: Room | null;
  roomTypes: AdminRoomType[];
  onClose: () => void;
}

export function RoomDialog({ open, room, roomTypes, onClose }: RoomDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={room ? `Edit room ${room.number}` : 'Add a room'}>
      {open && <RoomForm key={room?.id ?? 'new'} room={room} roomTypes={roomTypes} onDone={onClose} />}
    </Dialog>
  );
}

function RoomForm({ room, roomTypes, onDone }: { room: Room | null; roomTypes: AdminRoomType[]; onDone: () => void }) {
  // React Hook Form and the React Compiler's memoization don't mix in forms (see LoginPage).
  'use no memo';
  const save = useSaveRoom();
  const form = useForm<RoomRequestInput, unknown, RoomRequest>({
    resolver: zodResolver(roomSchema),
    defaultValues: {
      number: room?.number ?? '',
      roomTypeId: room?.roomTypeId ?? roomTypes[0]?.id ?? '',
      floor: room?.floor ?? 1,
      active: room?.active ?? true,
    },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((body) => save.mutate({ id: room?.id ?? null, body }, { onSuccess: onDone }))}
    >
      {save.error && <Alert tone="error">{save.error.message}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Room number" error={errors.number?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoCapitalize="characters"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              data-autofocus
              {...form.register('number')}
            />
          )}
        </Field>
        <Field label="Floor" error={errors.floor?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={0}
              inputMode="numeric"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...form.register('floor')}
            />
          )}
        </Field>
      </div>
      <Field label="Room type" error={errors.roomTypeId?.message}>
        {({ id, describedBy, invalid }) => (
          <Select id={id} aria-describedby={describedBy} aria-invalid={invalid} {...form.register('roomTypeId')}>
            {roomTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-4 accent-forest-800" {...form.register('active')} />
        In use (can be sold and given to guests)
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={save.isPending}>
          {room ? 'Save room' : 'Add room'}
        </Button>
      </div>
    </form>
  );
}
