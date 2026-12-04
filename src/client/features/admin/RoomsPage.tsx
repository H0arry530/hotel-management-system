import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { AdminRoomType } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Spinner';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { formatMoney } from '../../lib/format';
import { useRoomTypes } from './api';
import { PageHeader } from './PageHeader';
import { RoomTypeDialog } from './RoomTypeDialog';

type Editing = { room: AdminRoomType | null } | null;

export default function RoomsPage() {
  const roomTypes = useRoomTypes();
  const currency = useSiteConfig()?.hotel.currency ?? 'NGN';
  const [editing, setEditing] = useState<Editing>(null);

  return (
    <>
      <PageHeader
        eyebrow="Inventory"
        title="Rooms & rates"
        actions={
          <Button onClick={() => setEditing({ room: null })}>
            <Plus className="size-4" /> Add room type
          </Button>
        }
      />
      {roomTypes.error && <Alert tone="error">{roomTypes.error.message}</Alert>}
      {roomTypes.isPending ? (
        <Skeleton className="h-64" />
      ) : (
        roomTypes.data && (
          <div className="overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-ink/5">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-ink/5 text-xs tracking-[0.1em] text-muted uppercase">
                <tr>
                  <th className="px-5 py-4 font-semibold">Room type</th>
                  <th className="px-5 py-4 font-semibold">Price / night</th>
                  <th className="px-5 py-4 font-semibold">Sleeps</th>
                  <th className="px-5 py-4 font-semibold">Rooms</th>
                  <th className="px-5 py-4 font-semibold">Free tonight</th>
                  <th className="px-5 py-4 font-semibold">Online</th>
                  <th className="px-5 py-4">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5">
                {roomTypes.data.roomTypes.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-muted">
                      No room types yet.
                    </td>
                  </tr>
                )}
                {roomTypes.data.roomTypes.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        {r.imageUrl && <img src={r.imageUrl} alt="" className="h-12 w-16 rounded-lg object-cover" />}
                        <div>
                          <p className="font-semibold">{r.name}</p>
                          <p className="text-xs text-muted">{r.amenities.join(', ')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">{formatMoney(r.pricePerNight, currency)}</td>
                    <td className="px-5 py-4">{r.capacity}</td>
                    <td className="px-5 py-4">{r.totalRooms}</td>
                    <td className="px-5 py-4">{r.availableTonight}</td>
                    <td className="px-5 py-4">
                      {r.active ? <Badge tone="success">Shown</Badge> : <Badge>Hidden</Badge>}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing({ room: r })}
                        aria-label={`Edit ${r.name}`}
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
      <RoomTypeDialog open={editing !== null} room={editing?.room ?? null} onClose={() => setEditing(null)} />
    </>
  );
}
