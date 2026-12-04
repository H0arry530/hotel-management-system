// Postgres. In production and on Vercel (with Neon) it connects with DATABASE_URL; without one
// it runs an embedded Postgres (PGlite) in this process, in memory or in a folder, so local
// development and tests need no database server. Both behave the same to the rest of the app.
import fs from 'node:fs';
import path from 'node:path';
import type { PGlite, PGliteInterface } from '@electric-sql/pglite';
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';
import type {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  MovementKind,
  PaymentMethod,
  PaymentStatus,
  RemittanceMethod,
  RemittanceStatus,
  RemittingDepartment,
  SalesDepartment,
  StaffRole,
  StockLocation,
} from '@grandhaven/shared';

export type Row = Record<string, unknown>;

export interface Db {
  /** Runs one statement with $1, $2... parameters and returns its rows. */
  query<R = Row>(sql: string, params?: unknown[]): Promise<R[]>;
  /** The first row, or undefined. */
  one<R = Row>(sql: string, params?: unknown[]): Promise<R | undefined>;
  /** Runs one statement; returns how many rows it changed. */
  run(sql: string, params?: unknown[]): Promise<number>;
  /** Runs several statements (no parameters). */
  exec(sql: string): Promise<void>;
  /** Runs `fn` in a transaction (a savepoint when already in one). Rolls back if it throws. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Something that can run a parameterised query: a pg pool/client, or PGlite. */
interface Runner {
  query(sql: string, params?: unknown[]): Promise<{ rows: Row[]; affected: number }>;
}

type StartTx = <T>(fn: (inner: Runner) => Promise<T>) => Promise<T>;

function makeDb(runner: Runner, startTx: StartTx, close: () => Promise<void>, depth = 0): Db {
  return {
    query: async <R>(sql: string, params: unknown[] = []) => (await runner.query(sql, params)).rows as R[],
    one: async <R>(sql: string, params: unknown[] = []) => (await runner.query(sql, params)).rows[0] as R | undefined,
    run: async (sql, params = []) => (await runner.query(sql, params)).affected,
    exec: async (sql) => {
      await runner.query(sql);
    },
    tx: async (fn) => {
      if (depth > 0) {
        const name = `sp${depth}`;
        await runner.query(`SAVEPOINT ${name}`);
        try {
          const result = await fn(makeDb(runner, startTx, close, depth + 1));
          await runner.query(`RELEASE SAVEPOINT ${name}`);
          return result;
        } catch (err) {
          await runner.query(`ROLLBACK TO SAVEPOINT ${name}`);
          throw err;
        }
      }
      return startTx((inner) => fn(makeDb(inner, startTx, close, 1)));
    },
    close,
  };
}

// Counts and sums come back as bigint/numeric; every amount here fits in a JS number.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);

const CONNECTION_ERRORS = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  '57P01',
  '57P02',
  '57P03',
  '08001',
  '08003',
  '08006',
]);

/**
 * The connection broke (a socket left over from before the function slept, or a database
 * waking up), as opposed to the database rejecting the query.
 */
export function isConnectionError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return (
    !!e && (CONNECTION_ERRORS.has(e.code ?? '') || /connection terminated|connection.*closed/i.test(e.message ?? ''))
  );
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Reads can safely be sent again; writes outside a transaction are not (they may have run). */
const isRead = (sql: string) => /^\s*(select|with)\b/i.test(sql) && !/\b(insert|update|delete|for update)\b/i.test(sql);

export function connectPostgres(connectionString: string, poolSize = 5): Db {
  const local = /localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new pg.Pool({
    connectionString,
    max: poolSize,
    idleTimeoutMillis: 10_000,
    ssl: local || /sslmode=disable/.test(connectionString) ? undefined : { rejectUnauthorized: false },
  });
  // An idle connection dropping (e.g. the database restarting) must not crash the process.
  pool.on('error', (err) => console.error('Database connection dropped:', err.message));
  // On Vercel: close idle connections before the function is suspended, so a later request
  // doesn't pick up a dead one. Does nothing elsewhere.
  attachDatabasePool(pool);

  const wrap = (q: pg.Pool | pg.PoolClient, retryReads: boolean): Runner => ({
    query: async (sql, params) => {
      for (let attempt = 1; ; attempt++) {
        try {
          const r: pg.QueryResult | pg.QueryResult[] = await q.query(sql, params as unknown[]);
          // A multi-statement exec returns one result per statement.
          const last = Array.isArray(r) ? r.at(-1) : r;
          return { rows: (last?.rows ?? []) as Row[], affected: last?.rowCount ?? 0 };
        } catch (err) {
          if (!retryReads || attempt >= 3 || !isConnectionError(err) || !isRead(sql)) throw err;
          await pause(150 * attempt);
        }
      }
    },
  });
  return makeDb(
    wrap(pool, true),
    async (fn) => {
      // A dead connection fails at BEGIN, before anything ran: then it is safe to start again.
      let client: pg.PoolClient;
      for (let attempt = 1; ; attempt++) {
        client = await pool.connect();
        try {
          await client.query('BEGIN');
          break;
        } catch (err) {
          client.release(err as Error); // throw the broken connection away
          if (attempt >= 3 || !isConnectionError(err)) throw err;
          await pause(150 * attempt);
        }
      }
      try {
        const result = await fn(wrap(client, false));
        await client.query('COMMIT');
        client.release();
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        client.release(isConnectionError(err) ? (err as Error) : undefined);
        throw err;
      }
    },
    () => pool.end(),
  );
}

export function wrapPglite(pglite: PGliteInterface): Db {
  const wrap = (q: Pick<PGliteInterface, 'query' | 'exec'>): Runner => ({
    query: async (sql, params) => {
      if (!params || params.length === 0) {
        const results = await q.exec(sql);
        const last = results.at(-1);
        return { rows: (last?.rows ?? []) as Row[], affected: last?.affectedRows ?? 0 };
      }
      const r = await q.query(sql, params as unknown[]);
      return { rows: r.rows as Row[], affected: r.affectedRows ?? 0 };
    },
  });
  return makeDb(
    wrap(pglite),
    (fn) => pglite.transaction((tx) => fn(wrap(tx))),
    () => pglite.close(),
  );
}

/** An embedded Postgres: in memory, or kept in `dataDir`. */
export async function createPglite(dataDir?: string): Promise<PGlite> {
  const { PGlite, types } = await import('@electric-sql/pglite');
  if (dataDir) fs.mkdirSync(path.resolve(dataDir), { recursive: true });
  return PGlite.create({
    dataDir: dataDir ? path.resolve(dataDir) : undefined,
    parsers: { [types.INT8]: Number, [types.NUMERIC]: Number },
  });
}

/** Connects to DATABASE_URL, or opens an embedded database. Creates the tables if needed. */
export async function openDatabase(options: {
  url?: string | undefined;
  dataDir?: string | undefined;
  poolSize?: number;
}): Promise<Db> {
  const db = options.url
    ? connectPostgres(options.url, options.poolSize)
    : wrapPglite(await createPglite(options.dataDir));
  await migrate(db);
  return db;
}

// ---------- rows ----------

export interface RoomTypeRow {
  id: number;
  name: string;
  description: string;
  price_per_night: number; // whole currency units (e.g. naira)
  capacity: number; // max guests per room
  image_url: string;
  amenities: string[];
  active: boolean;
  created_at: Date;
}

/** A room type with its sellable room count (active rooms that are not out of order). */
export interface RoomTypeWithCount extends RoomTypeRow {
  total_rooms: number;
  room_count: number;
}

export interface RoomRow {
  id: number;
  number: string;
  room_type_id: number;
  floor: number;
  active: boolean;
  housekeeping: HousekeepingStatus;
  housekeeping_note: string;
  housekeeping_updated_at: Date | null;
  housekeeping_updated_by: number | null;
  created_at: Date;
}

export interface BookingRow {
  id: number;
  reference: string;
  room_type_id: number;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  check_in: string;
  check_out: string;
  nights: number;
  guests: number;
  rooms: number;
  total_amount: number;
  special_requests: string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  paystack_reference: string | null;
  paid_at: Date | null;
  hold_expires_at: Date | null;
  source: BookingSource;
  admin_notes: string;
  checked_in_at: Date | null;
  checked_out_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** A booking joined with its room type's name and image, and the rooms given at check-in. */
export interface BookingWithRoom extends BookingRow {
  room_name: string;
  room_image: string;
  /** Rooms given at check-in, as "id:number,id:number", or null. */
  assigned_rooms: string | null;
}

export interface MessageRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  message: string;
  is_read: boolean;
  created_at: Date;
}

export interface StaffRow {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
  password_hash: string;
  active: boolean;
  created_at: Date;
  last_login_at: Date | null;
}

export interface ItemRow {
  id: number;
  name: string;
  category: string;
  unit: string;
  reorder_level: number;
  cost_price: number;
  sale_price: number;
  active: boolean;
  created_at: Date;
}

export interface MovementRow {
  id: number;
  item_id: number;
  kind: MovementKind;
  from_location: StockLocation | null;
  to_location: StockLocation | null;
  quantity: number;
  unit_cost: number | null;
  unit_price: number | null;
  supplier: string;
  note: string;
  business_date: string;
  created_by: number | null;
  created_at: Date;
}

export interface SaleRow {
  id: number;
  department: SalesDepartment;
  business_date: string;
  item_id: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  movement_id: number | null;
  recorded_by: number | null;
  created_at: Date;
}

export interface RemittanceRow {
  id: number;
  department: RemittingDepartment;
  business_date: string;
  amount: number;
  method: RemittanceMethod;
  note: string;
  status: RemittanceStatus;
  submitted_by: number | null;
  submitted_at: Date;
  reviewed_by: number | null;
  reviewed_at: Date | null;
  review_note: string;
  edited_by: number | null;
  edited_at: Date | null;
  original_amount: number | null;
}

// ---------- schema ----------

/** Bump when the schema changes in a way old databases can't use. */
export const SCHEMA_VERSION = 4;

/** Held while creating tables, seeding or resetting, so app instances sharing a database take turns. */
export const SETUP_LOCK = 4_204_201;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key   text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE IF NOT EXISTS room_types (
  id              integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  price_per_night integer NOT NULL,
  capacity        integer NOT NULL DEFAULT 2,
  image_url       text NOT NULL DEFAULT '',
  amenities       jsonb NOT NULL DEFAULT '[]',
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff (
  id            integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  role          text NOT NULL,
  password_hash text NOT NULL,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS rooms (
  id                      integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  number                  text NOT NULL UNIQUE,
  room_type_id            integer NOT NULL REFERENCES room_types(id),
  floor                   integer NOT NULL DEFAULT 0,
  active                  boolean NOT NULL DEFAULT true,
  housekeeping            text NOT NULL DEFAULT 'clean',
  housekeeping_note       text NOT NULL DEFAULT '',
  housekeeping_updated_at timestamptz,
  housekeeping_updated_by integer REFERENCES staff(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rooms_type ON rooms(room_type_id);

CREATE TABLE IF NOT EXISTS bookings (
  id                 integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  reference          text NOT NULL UNIQUE,
  room_type_id       integer NOT NULL REFERENCES room_types(id),
  guest_name         text NOT NULL,
  guest_email        text NOT NULL,
  guest_phone        text NOT NULL,
  check_in           text NOT NULL,
  check_out          text NOT NULL,
  nights             integer NOT NULL,
  guests             integer NOT NULL,
  rooms              integer NOT NULL DEFAULT 1,
  total_amount       integer NOT NULL,
  special_requests   text NOT NULL DEFAULT '',
  status             text NOT NULL,
  payment_status     text NOT NULL DEFAULT 'unpaid',
  payment_method     text NOT NULL,
  paystack_reference text,
  paid_at            timestamptz,
  hold_expires_at    timestamptz,
  source             text NOT NULL DEFAULT 'online',
  admin_notes        text NOT NULL DEFAULT '',
  checked_in_at      timestamptz,
  checked_out_at     timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bookings_dates ON bookings(room_type_id, check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_bookings_psref ON bookings(paystack_reference);

CREATE TABLE IF NOT EXISTS booking_rooms (
  booking_id integer NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  room_id    integer NOT NULL REFERENCES rooms(id),
  PRIMARY KEY (booking_id, room_id)
);
CREATE INDEX IF NOT EXISTS idx_booking_rooms_room ON booking_rooms(room_id);

CREATE TABLE IF NOT EXISTS messages (
  id         integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  email      text NOT NULL,
  phone      text NOT NULL DEFAULT '',
  message    text NOT NULL,
  is_read    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items (
  id            integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name          text NOT NULL UNIQUE,
  category      text NOT NULL DEFAULT 'General',
  unit          text NOT NULL,
  reorder_level integer NOT NULL DEFAULT 0,
  cost_price    integer NOT NULL DEFAULT 0,
  sale_price    integer NOT NULL DEFAULT 0,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Every change to stock, ever: what moved, from where, to where, and who did it.
CREATE TABLE IF NOT EXISTS stock_movements (
  id            integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  item_id       integer NOT NULL REFERENCES items(id),
  kind          text NOT NULL,
  from_location text,
  to_location   text,
  quantity      integer NOT NULL CHECK (quantity > 0),
  unit_cost     integer,
  unit_price    integer,
  supplier      text NOT NULL DEFAULT '',
  note          text NOT NULL DEFAULT '',
  business_date text NOT NULL,
  created_by    integer REFERENCES staff(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (from_location IS NOT NULL OR to_location IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_movements_item ON stock_movements(item_id);
CREATE INDEX IF NOT EXISTS idx_movements_date ON stock_movements(business_date);

CREATE TABLE IF NOT EXISTS sales (
  id            integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  department    text NOT NULL,
  business_date text NOT NULL,
  item_id       integer REFERENCES items(id),
  description   text NOT NULL DEFAULT '',
  quantity      integer NOT NULL,
  unit_price    integer NOT NULL,
  total         integer NOT NULL,
  movement_id   integer REFERENCES stock_movements(id) ON DELETE SET NULL,
  recorded_by   integer REFERENCES staff(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(department, business_date);

CREATE TABLE IF NOT EXISTS remittances (
  id            integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  department    text NOT NULL,
  business_date text NOT NULL,
  amount        bigint NOT NULL CHECK (amount > 0),
  method        text NOT NULL,
  note          text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'pending',
  submitted_by  integer REFERENCES staff(id) ON DELETE SET NULL,
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_by   integer REFERENCES staff(id) ON DELETE SET NULL,
  reviewed_at   timestamptz,
  review_note   text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_remittances_date ON remittances(department, business_date);
-- Corrections after handing in (schema 4): who, when, and the amount first handed in.
ALTER TABLE remittances ADD COLUMN IF NOT EXISTS edited_by integer REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE remittances ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE remittances ADD COLUMN IF NOT EXISTS original_amount bigint;
`;

/** Every table except meta. */
export const ALL_TABLES = [
  'sales',
  'stock_movements',
  'items',
  'remittances',
  'booking_rooms',
  'bookings',
  'messages',
  'rooms',
  'staff',
  'room_types',
];

/** Creates the tables if they don't exist. Safe to run from several instances at once. */
export async function migrate(db: Db): Promise<void> {
  await db.tx(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock($1)', [SETUP_LOCK]);
    const hasMeta = await tx.one<{ ok: boolean }>(`SELECT to_regclass('public.meta') IS NOT NULL AS ok`);
    if (hasMeta?.ok) {
      const v = await tx.one<{ value: string }>(`SELECT value FROM meta WHERE key = 'schema_version'`);
      if (v && Number(v.value) > SCHEMA_VERSION) {
        throw new Error(`The database was set up by a newer version of this app (schema ${v.value}).`);
      }
    }
    await tx.exec(SCHEMA);
    await tx.query(
      `INSERT INTO meta (key, value) VALUES ('schema_version', $1)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      [String(SCHEMA_VERSION)],
    );
  });
}

/** Room types with their sellable room count. Add WHERE/ORDER BY after it. */
export const ROOM_TYPE_SELECT = `SELECT rt.*,
  (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id AND r.active AND r.housekeeping <> 'out_of_order')::int AS total_rooms,
  (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id)::int AS room_count
  FROM room_types rt`;

/** ISO 8601 for a timestamp from the database. */
export const toIso = (d: Date | string): string => new Date(d).toISOString();
