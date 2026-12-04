import { BedDouble, Users } from 'lucide-react';
import { motion } from 'motion/react';
import type { RoomOffer } from '../../../shared/types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatMoney, plural } from '../../lib/format';

function availabilityBadge(room: RoomOffer) {
  if (room.available === null) return null;
  if (room.available === 0) return <Badge tone="danger">Sold out</Badge>;
  if (!room.canBook || room.available <= 2) return <Badge tone="warn">Only {room.available} left</Badge>;
  return <Badge tone="success">Available</Badge>;
}

interface RoomCardProps {
  room: RoomOffer;
  currency: string;
  onBook: (room: RoomOffer) => void;
}

export function RoomCard({ room, currency, onBook }: RoomCardProps) {
  const soldOut = room.available === 0;
  return (
    <motion.article
      layout
      className="group flex flex-col overflow-hidden rounded-3xl bg-white shadow-[0_1px_2px_rgba(18,22,28,0.06),0_12px_40px_-12px_rgba(18,22,28,0.18)]"
      whileHover={soldOut ? undefined : { y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 26 }}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-sand-200">
        {room.imageUrl ? (
          <img
            src={room.imageUrl}
            alt={room.name}
            loading="lazy"
            className="size-full object-cover transition duration-[1.2s] ease-luxe group-hover:scale-105"
          />
        ) : (
          <div className="grid size-full place-items-center text-brass-500">
            <BedDouble aria-hidden className="size-12" />
          </div>
        )}
        {/* A light pill, so the badge stays readable on any photo. */}
        {room.available !== null && (
          <div className="absolute top-4 left-4 rounded-full bg-white/95 shadow-md backdrop-blur">
            {availabilityBadge(room)}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-2xl font-semibold">{room.name}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">{room.description}</p>
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Features">
          <li className="inline-flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1 text-xs font-medium">
            <Users aria-hidden className="size-3.5" />
            Up to {plural(room.capacity, 'guest')}
          </li>
          {room.amenities.map((a) => (
            <li key={a} className="rounded-full bg-sand-100 px-3 py-1 text-xs font-medium">
              {a}
            </li>
          ))}
        </ul>

        <div className="mt-auto flex items-end justify-between gap-4 pt-6">
          <div>
            <p>
              <span className="font-display text-3xl font-semibold">{formatMoney(room.pricePerNight, currency)}</span>
              <span className="text-sm text-muted"> / night</span>
            </p>
            {room.totalForStay !== null && (
              <p className="text-xs text-muted">
                {formatMoney(room.totalForStay, currency)} total
                {room.roomsNeeded > 1 && ` for ${room.roomsNeeded} rooms`}
              </p>
            )}
          </div>
          <Button
            onClick={() => onBook(room)}
            disabled={soldOut}
            aria-label={soldOut ? `${room.name} is sold out` : `Book ${room.name}`}
          >
            {soldOut ? 'Sold out' : 'Book now'}
          </Button>
        </div>
      </div>
    </motion.article>
  );
}
