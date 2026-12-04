import { RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { HOUSEKEEPING_LABELS, HOUSEKEEPING_STATUSES, type HousekeepingStatus, type Room } from '@grandhaven/shared';
import { formatShortDate, formatTimestamp } from '@grandhaven/shared/client';
import { Alert, Button, cn, Dialog, Field, HousekeepingBadge, Skeleton, Textarea } from '@grandhaven/shared/ui';
import { isReadyForGuest } from './bookingRules';
import { PageHeader } from './PageHeader';
import { useRooms, useSetHousekeeping } from './queries';

const FILTERS = {
  all: { label: 'All rooms', test: () => true },
  dirty: { label: 'Needs cleaning', test: (r: Room) => r.housekeeping === 'dirty' },
  ready: { label: 'Ready for guests', test: isReadyForGuest },
  occupied: { label: 'Occupied', test: (r: Room) => !!r.occupant },
  out_of_order: { label: 'Out of order', test: (r: Room) => r.housekeeping === 'out_of_order' },
} satisfies Record<string, { label: string; test: (r: Room) => boolean }>;
type Filter = keyof typeof FILTERS;

export default function RoomBoardPage() {
  const rooms = useRooms();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Room | null>(null);
  const active = rooms.data?.rooms.filter((r) => r.active) ?? [];
  const shown = active.filter(FILTERS[filter].test);
  const floors = [...new Set(shown.map((r) => r.floor))].sort((a, b) => a - b);

  return (
    <>
      <PageHeader
        eyebrow="Housekeeping"
        title="Room board"
        actions={
          <Button variant="outline" size="sm" onClick={() => void rooms.refetch()} loading={rooms.isFetching}>
            <RefreshCw className="size-4" /> Refresh
          </Button>
        }
      />
      {rooms.error && <Alert tone="error">{rooms.error.message}</Alert>}

      <div role="group" aria-label="Show" className="mb-6 flex flex-wrap gap-2">
        {(Object.keys(FILTERS) as Filter[]).map((key) => {
          const count = active.filter(FILTERS[key].test).length;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                'rounded-full px-4 py-2 text-sm font-medium ring-1 transition',
                filter === key ? 'bg-ink text-sand-50 ring-ink' : 'bg-white text-ink ring-ink/10 hover:ring-ink/30',
              )}
            >
              {FILTERS[key].label} <span className="opacity-60">{rooms.data ? count : ''}</span>
            </button>
          );
        })}
      </div>

      {rooms.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-3xl bg-white p-10 text-center text-muted ring-1 ring-ink/5">No rooms to show.</p>
      ) : (
        <div className="space-y-8">
          {floors.map((floor) => (
            <section key={floor} aria-labelledby={`floor-${floor}`}>
              <h2 id={`floor-${floor}`} className="mb-3 font-sans text-sm font-semibold tracking-normal text-muted">
                {floor === 0 ? 'Ground floor' : `Floor ${floor}`}
              </h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                <AnimatePresence initial={false}>
                  {shown
                    .filter((r) => r.floor === floor)
                    .map((room) => (
                      <motion.li
                        key={room.id}
                        layout
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <RoomCard room={room} onOpen={() => setEditing(room)} />
                      </motion.li>
                    ))}
                </AnimatePresence>
              </ul>
            </section>
          ))}
        </div>
      )}

      <HousekeepingDialog room={editing} onClose={() => setEditing(null)} />
    </>
  );
}

const STRIPES: Record<HousekeepingStatus, string> = {
  clean: 'bg-success',
  inspected: 'bg-brass-400',
  dirty: 'bg-warn',
  out_of_order: 'bg-danger',
};

function RoomCard({ room, onOpen }: { room: Room; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Room ${room.number}, ${HOUSEKEEPING_LABELS[room.housekeeping]}${room.occupant ? `, occupied by ${room.occupant.guestName}` : ', vacant'}. Update status`}
      className="relative flex h-full w-full flex-col gap-2 overflow-hidden rounded-2xl bg-white p-4 pl-5 text-left shadow-sm ring-1 ring-ink/5 transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <span aria-hidden className={cn('absolute inset-y-0 left-0 w-1.5', STRIPES[room.housekeeping])} />
      <span className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <span className="font-display text-3xl leading-none font-semibold">{room.number}</span>
        <HousekeepingBadge status={room.housekeeping} />
      </span>
      <span className="text-xs text-muted">{room.roomTypeName}</span>
      {room.occupant ? (
        <span className="text-sm">
          <span className="font-semibold">{room.occupant.guestName}</span>
          <span className="block text-xs text-muted">until {formatShortDate(room.occupant.checkOut)}</span>
        </span>
      ) : (
        <span className="text-sm text-muted">Vacant</span>
      )}
      {room.housekeepingNote && <span className="text-xs text-ink-soft">“{room.housekeepingNote}”</span>}
    </button>
  );
}

function HousekeepingDialog({ room, onClose }: { room: Room | null; onClose: () => void }) {
  return (
    <Dialog
      open={room !== null}
      onClose={onClose}
      title={room ? `Room ${room.number}` : ''}
      description={
        room
          ? `${room.roomTypeName} · ${room.occupant ? `${room.occupant.guestName} until ${formatShortDate(room.occupant.checkOut)}` : 'Vacant'}`
          : undefined
      }
    >
      {room && <HousekeepingForm key={room.id} room={room} onDone={onClose} />}
    </Dialog>
  );
}

function HousekeepingForm({ room, onDone }: { room: Room; onDone: () => void }) {
  const save = useSetHousekeeping();
  const [status, setStatus] = useState<HousekeepingStatus>(room.housekeeping);
  const [note, setNote] = useState(room.housekeepingNote);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ id: room.id, body: { status, note } }, { onSuccess: onDone });
      }}
    >
      {save.error && <Alert tone="error">{save.error.message}</Alert>}
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">Status</legend>
        <div className="grid grid-cols-2 gap-2">
          {HOUSEKEEPING_STATUSES.map((s) => (
            <label
              key={s}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm ring-1 transition',
                status === s ? 'bg-forest-800 text-white ring-forest-800' : 'bg-white ring-ink/10 hover:ring-ink/30',
              )}
            >
              <input
                type="radio"
                name="housekeeping"
                value={s}
                checked={status === s}
                onChange={() => {
                  setStatus(s);
                  // A note usually describes the old status ("guest checked out"); clear it unless edited.
                  if (note === room.housekeepingNote) setNote('');
                }}
                className="accent-brass-400"
              />
              {HOUSEKEEPING_LABELS[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        label="Note"
        hint="Optional, e.g. what needs fixing"
        error={note.length > 300 ? 'Keep it under 300 characters.' : undefined}
      >
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
      {room.housekeepingUpdatedAt && (
        <p className="text-xs text-muted">
          Last updated {formatTimestamp(room.housekeepingUpdatedAt)}
          {room.housekeepingUpdatedBy && ` by ${room.housekeepingUpdatedBy}`}.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={save.isPending} disabled={note.length > 300}>
          Save
        </Button>
      </div>
    </form>
  );
}
