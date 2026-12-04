// SQLite through Node's built-in driver (node:sqlite), so there is no native module to compile
// or ship. A thin wrapper gives typed statements and better-sqlite3-style transactions.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import type {
  BookingSource,
  BookingStatus,
  HousekeepingStatus,
  PaymentMethod,
  PaymentStatus,
  StaffRole,
} from '@grandhaven/shared';

type Params = unknown[] | Record<string, unknown>;
type Args<P extends Params> = P extends unknown[] ? P : [P];

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Statement<P extends Params, R> {
  get(...params: Args<P>): R | undefined;
  all(...params: Args<P>): R[];
  run(...params: Args<P>): RunResult;
}

export interface DB {
  prepare<P extends Params = unknown[], R = unknown>(sql: string): Statement<P, R>;
  exec(sql: string): void;
  /** Wraps `fn` so it runs in a transaction (a savepoint when nested). Call the result to run it. */
  transaction<T>(fn: () => T): () => T;
  close(): void;
}

const toInput = (v: unknown): SQLInputValue => (v === undefined ? null : (v as SQLInputValue));

/**
 * Named parameters (@name) are passed as an object. node:sqlite rejects keys the SQL does not
 * use, so only the ones it names are bound.
 */
function bindArgs(sql: string, params: unknown[]): SQLInputValue[] | [Record<string, SQLInputValue>] {
  const [first] = params;
  if (params.length === 1 && first !== null && typeof first === 'object' && !ArrayBuffer.isView(first)) {
    const names = new Set([...sql.matchAll(/[@:$]([A-Za-z_]\w*)/g)].map((m) => m[1]!));
    const named: Record<string, SQLInputValue> = {};
    for (const [k, v] of Object.entries(first)) if (names.has(k)) named[k] = toInput(v);
    return [named];
  }
  return params.map(toInput);
}

const plain = <R>(row: unknown): R => ({ ...(row as object) }) as R; // node:sqlite rows have a null prototype

function wrap(raw: DatabaseSync): DB {
  const cache = new Map<string, StatementSync>();
  let depth = 0;

  return {
    prepare<P extends Params, R>(sql: string): Statement<P, R> {
      let stmt = cache.get(sql);
      if (!stmt) {
        stmt = raw.prepare(sql);
        cache.set(sql, stmt);
      }
      const s = stmt;
      const call = (params: unknown[]) => bindArgs(sql, params) as SQLInputValue[];
      return {
        get: (...params) => {
          const row = s.get(...call(params));
          return row === undefined ? undefined : plain<R>(row);
        },
        all: (...params) => s.all(...call(params)).map((row) => plain<R>(row)),
        run: (...params) => {
          const r = s.run(...call(params));
          return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
        },
      };
    },
    exec: (sql) => raw.exec(sql),
    transaction<T>(fn: () => T) {
      return () => {
        const name = `sp${depth}`;
        raw.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
        depth += 1;
        try {
          const result = fn();
          depth -= 1;
          raw.exec(depth === 0 ? 'COMMIT' : `RELEASE ${name}`);
          return result;
        } catch (err) {
          depth -= 1;
          raw.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
          throw err;
        }
      };
    },
    close: () => raw.close(),
  };
}

export interface RoomTypeRow {
  id: number;
  name: string;
  description: string;
  price_per_night: number; // whole currency units (e.g. naira)
  capacity: number; // max guests per room
  image_url: string;
  amenities: string; // JSON array of strings
  active: 0 | 1;
  created_at: string;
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
  active: 0 | 1;
  housekeeping: HousekeepingStatus;
  housekeeping_note: string;
  housekeeping_updated_at: string | null;
  housekeeping_updated_by: number | null;
  created_at: string;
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
  paid_at: string | null;
  hold_expires_at: string | null; // "YYYY-MM-DD HH:MM:SS" UTC
  source: BookingSource;
  admin_notes: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A booking joined with its room type's name and image. */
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
  is_read: 0 | 1;
  created_at: string;
}

export interface StaffRow {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
  password_hash: string;
  active: 0 | 1;
  created_at: string;
  last_login_at: string | null;
}

/** Bump when the schema changes in a way old database files can't use. */
const SCHEMA_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS room_types (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  price_per_night INTEGER NOT NULL,
  capacity        INTEGER NOT NULL DEFAULT 2,
  image_url       TEXT NOT NULL DEFAULT '',
  amenities       TEXT NOT NULL DEFAULT '[]',
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  role          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS rooms (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  number                  TEXT NOT NULL UNIQUE,
  room_type_id            INTEGER NOT NULL REFERENCES room_types(id),
  floor                   INTEGER NOT NULL DEFAULT 0,
  active                  INTEGER NOT NULL DEFAULT 1,
  housekeeping            TEXT NOT NULL DEFAULT 'clean',
  housekeeping_note       TEXT NOT NULL DEFAULT '',
  housekeeping_updated_at TEXT,
  housekeeping_updated_by INTEGER REFERENCES staff(id),
  created_at              TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rooms_type ON rooms(room_type_id);

CREATE TABLE IF NOT EXISTS bookings (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  reference          TEXT NOT NULL UNIQUE,
  room_type_id       INTEGER NOT NULL REFERENCES room_types(id),
  guest_name         TEXT NOT NULL,
  guest_email        TEXT NOT NULL,
  guest_phone        TEXT NOT NULL,
  check_in           TEXT NOT NULL,
  check_out          TEXT NOT NULL,
  nights             INTEGER NOT NULL,
  guests             INTEGER NOT NULL,
  rooms              INTEGER NOT NULL DEFAULT 1,
  total_amount       INTEGER NOT NULL,
  special_requests   TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL,
  payment_status     TEXT NOT NULL DEFAULT 'unpaid',
  payment_method     TEXT NOT NULL,
  paystack_reference TEXT,
  paid_at            TEXT,
  hold_expires_at    TEXT,
  source             TEXT NOT NULL DEFAULT 'online',
  admin_notes        TEXT NOT NULL DEFAULT '',
  checked_in_at      TEXT,
  checked_out_at     TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_bookings_dates ON bookings(room_type_id, check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_bookings_psref ON bookings(paystack_reference);

-- Which rooms a booking was given at check-in.
CREATE TABLE IF NOT EXISTS booking_rooms (
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  room_id    INTEGER NOT NULL REFERENCES rooms(id),
  PRIMARY KEY (booking_id, room_id)
);
CREATE INDEX IF NOT EXISTS idx_booking_rooms_room ON booking_rooms(room_id);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  phone      TEXT NOT NULL DEFAULT '',
  message    TEXT NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** Opens (or creates) the database and makes sure the schema exists. */
export function openDatabase(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const raw = new DatabaseSync(file);
  const db = wrap(raw);
  const version = db.prepare<[], { user_version: number }>('PRAGMA user_version').get()?.user_version ?? 0;
  const hasTables =
    (db.prepare<[], { n: number }>(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'`).get()?.n ?? 0) > 0;
  if (hasTables && version < SCHEMA_VERSION) {
    raw.close();
    throw new Error(
      `The database file ${file} was made by an older version of this app. Move it aside (or delete it) and start again.`,
    );
  }
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  return db;
}

/** SQLite's "YYYY-MM-DD HH:MM:SS" UTC format, which sorts and compares as text. */
export function toSqlTime(d: Date): string {
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

/** Converts a stored UTC timestamp (SQLite or ISO format) to ISO 8601. */
export function toIso(value: string): string {
  if (value.includes('T')) return new Date(value).toISOString();
  return new Date(`${value.replace(' ', 'T')}Z`).toISOString();
}

/** Room types with their sellable room count. Add WHERE/ORDER BY after it. */
export const ROOM_TYPE_SELECT = `SELECT rt.*,
  (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id AND r.active = 1 AND r.housekeeping != 'out_of_order') AS total_rooms,
  (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id) AS room_count
  FROM room_types rt`;
