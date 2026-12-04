import { CalendarDays, Search, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { addDays, todayLocal } from '../../../shared/dates';
import { Button } from '../../components/ui/Button';
import type { StaySearch } from '../rooms/useStaySearch';

const GUEST_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10];

const label = 'flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.15em] text-muted uppercase';
const control = 'w-full bg-transparent pt-1 text-base font-medium text-ink outline-none';

/** The "check availability" card that overlaps the hero. */
export function SearchPanel({ search, onSearch }: { search: StaySearch; onSearch: (s: StaySearch) => void }) {
  const [draft, setDraft] = useState(search);
  const valid = draft.checkOut > draft.checkIn;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onSearch(draft);
    document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <motion.form
      id="search"
      onSubmit={submit}
      aria-label="Check availability"
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 1.1, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
      className="relative z-10 mx-auto -mt-16 grid max-w-5xl scroll-mt-28 gap-px overflow-hidden rounded-3xl bg-ink/10 shadow-2xl shadow-ink/15 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.8fr_auto]"
    >
      <label className="flex flex-col bg-white px-6 py-4">
        <span className={label}>
          <CalendarDays aria-hidden className="size-3.5" /> Check-in
        </span>
        <input
          type="date"
          className={control}
          min={todayLocal()}
          value={draft.checkIn}
          required
          onChange={(e) => {
            const checkIn = e.target.value;
            setDraft((d) => ({ ...d, checkIn, checkOut: d.checkOut > checkIn ? d.checkOut : addDays(checkIn, 1) }));
          }}
        />
      </label>
      <label className="flex flex-col bg-white px-6 py-4">
        <span className={label}>
          <CalendarDays aria-hidden className="size-3.5" /> Check-out
        </span>
        <input
          type="date"
          className={control}
          min={addDays(draft.checkIn, 1)}
          value={draft.checkOut}
          required
          aria-invalid={!valid}
          onChange={(e) => setDraft((d) => ({ ...d, checkOut: e.target.value }))}
        />
      </label>
      <label className="flex flex-col bg-white px-6 py-4">
        <span className={label}>
          <Users aria-hidden className="size-3.5" /> Guests
        </span>
        <select
          className={control}
          value={draft.guests}
          onChange={(e) => setDraft((d) => ({ ...d, guests: Number(e.target.value) }))}
        >
          {GUEST_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? 'guest' : 'guests'}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center bg-white p-3">
        <Button type="submit" variant="primary" size="lg" disabled={!valid} className="h-full w-full rounded-2xl">
          <Search aria-hidden className="size-4" /> Search rooms
        </Button>
      </div>
    </motion.form>
  );
}
