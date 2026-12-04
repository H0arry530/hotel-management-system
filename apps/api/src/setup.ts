// Fills a new database, and (in demo mode) puts the sample data back on request or on a timer.
import type { AppContext } from './context.js';
import { seedDemoData } from './demo.js';
import { seedRoomTypes, seedStaff } from './seed.js';

/** Sample rooms, the staff accounts, and in demo mode the sample bookings and messages. */
export function seedDatabase(ctx: Pick<AppContext, 'db' | 'config' | 'now'>): void {
  const { db, config } = ctx;
  seedRoomTypes(db);
  seedStaff(
    db,
    config.demo
      ? config.demoStaff
      : [{ name: 'Manager', email: config.admin.email, role: 'manager', password: config.admin.password }],
  );
  if (config.demo) seedDemoData(ctx);
}

export interface DemoControl {
  /** When the sample data was last put back. */
  readonly seededAt: Date;
  /** Deletes everything and puts the sample data back. */
  reset(): void;
  /** Resets if the data is older than the configured interval. Returns true if it did. */
  resetIfDue(): boolean;
}

// Children before parents, so foreign keys are never broken mid-way.
const TABLES = ['booking_rooms', 'bookings', 'messages', 'rooms', 'staff', 'room_types'];

export function createDemoControl(ctx: Pick<AppContext, 'db' | 'config' | 'now'>): DemoControl {
  const { db, config, now } = ctx;
  let seededAt = now();

  function reset() {
    db.transaction(() => {
      for (const table of TABLES) db.exec(`DELETE FROM ${table}`);
      // Restart ids, so staff keep the same ids (and sessions) after a reset.
      db.exec(`DELETE FROM sqlite_sequence`);
      seedDatabase(ctx);
    })();
    seededAt = now();
  }

  return {
    get seededAt() {
      return seededAt;
    },
    reset,
    resetIfDue() {
      if (now().getTime() - seededAt.getTime() < config.demoResetHours * 60 * 60 * 1000) return false;
      reset();
      return true;
    },
  };
}
