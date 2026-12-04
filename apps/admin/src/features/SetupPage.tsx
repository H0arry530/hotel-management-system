import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { AdminRoomType, Room } from '@grandhaven/shared';
import { formatMoney, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Badge, Button, HousekeepingBadge, Skeleton } from '@grandhaven/shared/ui';
import { PageHeader, Panel } from './PageHeader';
import { useRooms, useRoomTypes } from './queries';
import { RoomDialog } from './RoomDialog';
import { RoomTypeDialog } from './RoomTypeDialog';

/** Manager setup: room types and rates, and the room numbers of each type. */
export default function SetupPage() {
  const [editingType, setEditingType] = useState<{ type: AdminRoomType | null } | null>(null);
  const [editingRoom, setEditingRoom] = useState<{ room: Room | null } | null>(null);
  const roomTypes = useRoomTypes();

  return (
    <>
      <PageHeader eyebrow="Inventory" title="Rooms & rates" />
      <Panel
        title="Room types"
        actions={
          <Button size="sm" onClick={() => setEditingType({ type: null })}>
            <Plus className="size-4" /> Add room type
          </Button>
        }
      >
        <RoomTypesTable onEdit={(type) => setEditingType({ type })} />
      </Panel>
      <Panel
        title="Room numbers"
        className="mt-8"
        actions={
          <Button size="sm" onClick={() => setEditingRoom({ room: null })} disabled={!roomTypes.data?.roomTypes.length}>
            <Plus className="size-4" /> Add room
          </Button>
        }
      >
        <RoomsTable onEdit={(room) => setEditingRoom({ room })} />
      </Panel>
      <RoomTypeDialog
        open={editingType !== null}
        room={editingType?.type ?? null}
        onClose={() => setEditingType(null)}
      />
      <RoomDialog
        open={editingRoom !== null}
        room={editingRoom?.room ?? null}
        roomTypes={roomTypes.data?.roomTypes ?? []}
        onClose={() => setEditingRoom(null)}
      />
    </>
  );
}

const th = 'px-4 py-3 font-semibold';
const td = 'px-4 py-3';

function RoomTypesTable({ onEdit }: { onEdit: (type: AdminRoomType) => void }) {
  const roomTypes = useRoomTypes();
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  if (roomTypes.isPending) return <Skeleton className="h-48" />;
  if (roomTypes.error) return <Alert tone="error">{roomTypes.error.message}</Alert>;
  return (
    <div className="-mx-6 relative overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-ink/5 text-xs tracking-[0.1em] text-muted uppercase">
          <tr>
            <th className={th}>Room type</th>
            <th className={th}>Price / night</th>
            <th className={th}>Sleeps</th>
            <th className={th}>Rooms for sale</th>
            <th className={th}>Free tonight</th>
            <th className={th}>Online</th>
            <th className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/5">
          {roomTypes.data.roomTypes.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-muted">
                No room types yet.
              </td>
            </tr>
          )}
          {roomTypes.data.roomTypes.map((r) => (
            <tr key={r.id}>
              <td className={td}>
                <div className="flex items-center gap-3">
                  {r.imageUrl && <img src={r.imageUrl} alt="" className="h-12 w-16 rounded-lg object-cover" />}
                  <div>
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-xs text-muted">{r.amenities.join(', ')}</p>
                  </div>
                </div>
              </td>
              <td className={td}>{formatMoney(r.pricePerNight, currency)}</td>
              <td className={td}>{r.capacity}</td>
              <td className={td}>
                {r.totalRooms}
                {r.roomCount !== r.totalRooms && <span className="text-xs text-muted"> of {r.roomCount}</span>}
              </td>
              <td className={td}>{r.availableTonight}</td>
              <td className={td}>{r.active ? <Badge tone="success">Shown</Badge> : <Badge>Hidden</Badge>}</td>
              <td className={`${td} text-right`}>
                <Button size="sm" variant="outline" onClick={() => onEdit(r)} aria-label={`Edit ${r.name}`}>
                  Edit
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-6 pt-4 text-xs text-muted">
        Rooms for sale: active room numbers that are not out of order. Add or remove rooms below.
      </p>
    </div>
  );
}

function RoomsTable({ onEdit }: { onEdit: (room: Room) => void }) {
  const rooms = useRooms();
  if (rooms.isPending) return <Skeleton className="h-48" />;
  if (rooms.error) return <Alert tone="error">{rooms.error.message}</Alert>;
  return (
    <div className="-mx-6 relative overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="border-b border-ink/5 text-xs tracking-[0.1em] text-muted uppercase">
          <tr>
            <th className={th}>Room</th>
            <th className={th}>Floor</th>
            <th className={th}>Type</th>
            <th className={th}>Status</th>
            <th className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/5">
          {rooms.data.rooms.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-10 text-center text-muted">
                No rooms yet.
              </td>
            </tr>
          )}
          {rooms.data.rooms.map((r) => (
            <tr key={r.id} className={r.active ? undefined : 'text-muted'}>
              <td className={`${td} font-display text-xl font-semibold`}>{r.number}</td>
              <td className={td}>{r.floor}</td>
              <td className={td}>{r.roomTypeName}</td>
              <td className={td}>
                {r.active ? <HousekeepingBadge status={r.housekeeping} /> : <Badge>Not in use</Badge>}
              </td>
              <td className={`${td} text-right`}>
                <Button size="sm" variant="outline" onClick={() => onEdit(r)} aria-label={`Edit room ${r.number}`}>
                  Edit
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
