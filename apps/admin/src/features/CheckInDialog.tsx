import { Check } from 'lucide-react';
import { useState } from 'react';
import { HOUSEKEEPING_LABELS, type AdminBooking, type Room } from '@grandhaven/shared';
import { formatShortDate, plural } from '@grandhaven/shared/client';
import { Alert, Button, cn, Dialog, HousekeepingBadge, Skeleton } from '@grandhaven/shared/ui';
import { isReadyForGuest } from './bookingRules';
import { useCheckIn, useRooms } from './queries';

interface CheckInDialogProps {
  booking: AdminBooking;
  open: boolean;
  onClose: () => void;
}

/** Check-in: pick which rooms of the booked type the guest gets. */
export function CheckInDialog({ booking, open, onClose }: CheckInDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Check in ${booking.guestName}`}
      description={`${booking.reference} · ${booking.roomName}${booking.rooms > 1 ? ` × ${booking.rooms}` : ''} · until ${formatShortDate(booking.checkOut)}`}
      className="sm:max-w-xl"
    >
      {/* Keyed so the choice starts fresh each time the dialog opens. */}
      {open && <RoomPicker key={booking.id} booking={booking} onDone={onClose} />}
    </Dialog>
  );
}

function RoomPicker({ booking, onDone }: { booking: AdminBooking; onDone: () => void }) {
  const rooms = useRooms();
  const checkIn = useCheckIn();
  const ofType = (rooms.data?.rooms ?? []).filter((r) => r.roomTypeId === booking.roomTypeId && r.active);
  const ready = ofType.filter(isReadyForGuest);
  // Suggest the first ready rooms; staff can change the choice.
  const [picked, setPicked] = useState<number[] | null>(null);
  const chosen = picked ?? ready.slice(0, booking.rooms).map((r) => r.id);
  const need = booking.rooms;

  function toggle(room: Room) {
    setPicked((prev) => {
      const current = prev ?? chosen;
      if (current.includes(room.id)) return current.filter((id) => id !== room.id);
      return need === 1 ? [room.id] : [...current, room.id].slice(-need);
    });
  }

  if (rooms.isPending) return <Skeleton className="h-40" />;
  if (rooms.error) return <Alert tone="error">{rooms.error.message}</Alert>;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        checkIn.mutate({ id: booking.id, roomIds: chosen }, { onSuccess: onDone });
      }}
    >
      {checkIn.error && <Alert tone="error">{checkIn.error.message}</Alert>}
      {ready.length < need && (
        <Alert tone="error">
          Only {plural(ready.length, 'room')} of this type {ready.length === 1 ? 'is' : 'are'} ready. Mark a room clean
          on the room board, or ask housekeeping.
        </Alert>
      )}
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">
          Choose {plural(need, 'room')} ({chosen.length} chosen)
        </legend>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ofType.map((room) => {
            const selectable = isReadyForGuest(room);
            const selected = chosen.includes(room.id);
            return (
              <li key={room.id}>
                <label
                  className={cn(
                    'flex h-full cursor-pointer flex-col gap-1.5 rounded-2xl p-3 ring-1 transition',
                    selected ? 'bg-sand-100 ring-2 ring-forest-700' : 'bg-white ring-ink/10 hover:ring-brass-400',
                    !selectable && 'cursor-not-allowed opacity-55 hover:ring-ink/10',
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selected}
                    disabled={!selectable}
                    onChange={() => toggle(room)}
                    aria-label={`Room ${room.number}${selectable ? '' : room.occupant ? ', occupied' : `, ${HOUSEKEEPING_LABELS[room.housekeeping]}`}`}
                  />
                  <span className="flex items-center justify-between font-display text-2xl font-semibold">
                    {room.number}
                    {selected && <Check aria-hidden className="size-4 text-forest-700" />}
                  </span>
                  {room.occupant ? (
                    <span className="text-xs">Occupied</span>
                  ) : (
                    <HousekeepingBadge status={room.housekeeping} className="self-start" />
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Close
        </Button>
        <Button type="submit" loading={checkIn.isPending} disabled={chosen.length !== need}>
          Check in
        </Button>
      </div>
    </form>
  );
}
