import { useState } from 'react';
import type { RoomOffer, SiteConfig } from '../../../shared/types';
import { Alert } from '../../components/ui/Alert';
import { Reveal } from '../../components/ui/Reveal';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { Skeleton } from '../../components/ui/Spinner';
import { formatDate, plural } from '../../lib/format';
import { BookingDialog } from './BookingDialog';
import { useRooms } from './queries';
import { RoomCard } from './RoomCard';
import type { StaySearch } from './useStaySearch';

export function RoomsSection({ search, config }: { search: StaySearch; config: SiteConfig }) {
  const rooms = useRooms(search);
  const [selected, setSelected] = useState<RoomOffer | null>(null);
  const currency = config.hotel.currency;

  return (
    <section id="rooms" aria-labelledby="rooms-title" className="scroll-mt-20 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <SectionHeading eyebrow="Stay with us" title={<span id="rooms-title">Rooms &amp; suites</span>}>
            <p aria-live="polite">
              {rooms.data?.nights
                ? `${formatDate(search.checkIn, { year: undefined })} → ${formatDate(search.checkOut, { year: undefined })} · ${plural(rooms.data.nights, 'night')} · ${plural(search.guests, 'guest')}`
                : 'Choose your dates to see live availability and the total for your stay.'}
            </p>
          </SectionHeading>
        </Reveal>

        <div className="mt-14">
          {rooms.isError && <Alert tone="error">{rooms.error.message}</Alert>}
          {rooms.isPending && (
            <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading rooms">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-[30rem] rounded-3xl" />
              ))}
            </div>
          )}
          {rooms.data && rooms.data.rooms.length === 0 && (
            <p className="text-muted">No rooms are listed yet. Please contact us on WhatsApp.</p>
          )}
          {rooms.data && rooms.data.rooms.length > 0 && (
            <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
              {rooms.data.rooms.map((room) => (
                <RoomCard key={room.id} room={room} currency={currency} onBook={setSelected} />
              ))}
            </div>
          )}
        </div>
      </div>

      <BookingDialog room={selected} search={search} config={config} onClose={() => setSelected(null)} />
    </section>
  );
}
