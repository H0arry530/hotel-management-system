import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { BookingSource, BookingStatus, PaymentMethod, PaymentStatus } from '../shared/constants.js';

export type DB = Database.Database;

export interface RoomTypeRow {
  id: number;
  name: string;
  description: string;
  price_per_night: number; // whole currency units (e.g. naira)
  capacity: number; // max guests per room
  total_rooms: number;
  image_url: string;
  amenities: string; // JSON array of strings
  active: 0 | 1;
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
  created_at: string;
  updated_at: string;
}

/** A booking joined with its room type's name and image. */
export interface BookingWithRoom extends BookingRow {
  room_name: string;
  room_image: string;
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

const SCHEMA = `
CREATE TABLE IF NOT EXISTS room_types (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  price_per_night INTEGER NOT NULL,
  capacity        INTEGER NOT NULL DEFAULT 2,
  total_rooms     INTEGER NOT NULL DEFAULT 1,
  image_url       TEXT NOT NULL DEFAULT '',
  amenities       TEXT NOT NULL DEFAULT '[]',
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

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
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_bookings_dates ON bookings(room_type_id, check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_bookings_psref ON bookings(paystack_reference);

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
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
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
