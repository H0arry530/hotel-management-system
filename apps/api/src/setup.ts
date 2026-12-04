// Fills a new database, and (in demo mode) puts the sample data back on request or on a timer.
// Several app instances can share one database, so seeding and resets hold a database lock and
// the time of the last reset is kept in the database, not in memory.
import type { Config } from './config.js';
import { ALL_TABLES, SETUP_LOCK, type Db } from './db.js';
import { seedDemoData } from './demo.js';
import { seedRoomTypes, seedStaff } from './seed.js';

interface SetupDeps {
  db: Db;
  config: Config;
  now: () => Date;
}

async function seedAll(tx: Db, { config, now }: SetupDeps) {
  await seedRoomTypes(tx);
  await seedStaff(
    tx,
    config.demo
      ? config.demoStaff
      : [{ name: 'Manager', email: config.admin.email, role: 'manager', password: config.admin.password }],
    { demo: config.demo },
  );
  if (config.demo) {
    await seedDemoData(tx, config, now);
    await tx.run(
      `INSERT INTO meta (key, value) VALUES ('demo_seeded_at', $1)
       ON CONFLICT (key) DO NOTHING`,
      [now().toISOString()],
    );
  }
}

/** Sample rooms, the staff accounts, and in demo mode the sample data. Does nothing to a filled database. */
export async function seedDatabase(deps: SetupDeps): Promise<void> {
  await deps.db.tx(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK]);
    await seedAll(tx, deps);
  });
}

export interface DemoControl {
  /** When the sample data was last put back. */
  seededAt(): Promise<Date>;
  /** Deletes everything and puts the sample data back. */
  reset(): Promise<void>;
  /** Resets if the data is older than the configured interval. Returns true if it did. */
  resetIfDue(): Promise<boolean>;
}

export function createDemoControl(deps: SetupDeps): DemoControl {
  const { db, config, now } = deps;
  const intervalMs = config.demoResetHours * 60 * 60 * 1000;

  const readSeededAt = async (q: Db) => {
    const row = await q.one<{ value: string }>(`SELECT value FROM meta WHERE key = 'demo_seeded_at'`);
    return row ? new Date(row.value) : null;
  };

  async function resetIn(tx: Db) {
    // Restart ids, so staff keep the same ids (and sessions) after a reset.
    await tx.exec(`TRUNCATE ${ALL_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
    await tx.run(`DELETE FROM meta WHERE key = 'demo_seeded_at'`);
    await seedAll(tx, deps);
  }

  return {
    async seededAt() {
      return (await readSeededAt(db)) ?? now();
    },
    reset: () =>
      db.tx(async (tx) => {
        await tx.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK]);
        await resetIn(tx);
      }),
    async resetIfDue() {
      const seeded = await readSeededAt(db);
      if (seeded && now().getTime() - seeded.getTime() < intervalMs) return false;
      return db.tx(async (tx) => {
        await tx.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK]);
        // Another instance may have reset it while we waited for the lock.
        const again = await readSeededAt(tx);
        if (again && now().getTime() - again.getTime() < intervalMs) return false;
        await resetIn(tx);
        return true;
      });
    },
  };
}
