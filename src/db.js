const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const config = require('./config');

let dbFile = config.dbPath;
if (!dbFile) {
  const dataDir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  dbFile = path.join(dataDir, 'hotel.db');
}

const db = new Database(dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS room_types (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  price_per_night INTEGER NOT NULL,           -- whole currency units (e.g. naira)
  capacity        INTEGER NOT NULL DEFAULT 2, -- max guests per room
  total_rooms     INTEGER NOT NULL DEFAULT 1, -- how many rooms of this type exist
  image_url       TEXT NOT NULL DEFAULT '',
  amenities       TEXT NOT NULL DEFAULT '[]', -- JSON array of strings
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
  check_in           TEXT NOT NULL,   -- YYYY-MM-DD
  check_out          TEXT NOT NULL,   -- YYYY-MM-DD
  nights             INTEGER NOT NULL,
  guests             INTEGER NOT NULL,
  rooms              INTEGER NOT NULL DEFAULT 1,
  total_amount       INTEGER NOT NULL,
  special_requests   TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL,   -- pending_payment | confirmed | checked_in | checked_out | cancelled | expired
  payment_status     TEXT NOT NULL DEFAULT 'unpaid', -- unpaid | paid | refunded
  payment_method     TEXT NOT NULL,   -- paystack | pay_at_hotel | cash | transfer | pos
  paystack_reference TEXT,
  paid_at            TEXT,
  hold_expires_at    TEXT,
  source             TEXT NOT NULL DEFAULT 'online', -- online | walk_in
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
`);

// ---------- helpers ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// "Today" in the hotel's time zone (en-CA formats dates as YYYY-MM-DD).
const hotelDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.hotel.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
});
function todayLocal(now = new Date()) {
  return hotelDate.format(now);
}

function nightsBetween(checkIn, checkOut) {
  return Math.round((Date.parse(checkOut + 'T00:00:00Z') - Date.parse(checkIn + 'T00:00:00Z')) / 86400000);
}

function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function newReference() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return 'HB-' + s;
}

function sqlNow() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

// Bookings that currently occupy inventory.
const ACTIVE_SQL = `(status IN ('confirmed','checked_in')
  OR (status = 'pending_payment' AND hold_expires_at > ?))`;

/** True when a booking row currently takes up rooms (same rule as ACTIVE_SQL). */
function holdsInventory(b) {
  if (['confirmed', 'checked_in'].includes(b.status)) return true;
  return b.status === 'pending_payment' && !!b.hold_expires_at && b.hold_expires_at > sqlNow();
}

/**
 * Busiest night for a room type in [from, to): the most rooms taken by active bookings.
 * `to` may be omitted to mean "until the last booked night".
 * Counts per night so non-overlapping bookings don't double count.
 */
function maxRoomsBooked(roomTypeId, from, to = null, excludeBookingId = 0) {
  const rows = db
    .prepare(
      `SELECT check_in, check_out, rooms FROM bookings
       WHERE room_type_id = ? AND id != ? AND (? IS NULL OR check_in < ?) AND check_out > ? AND ${ACTIVE_SQL}`
    )
    .all(roomTypeId, excludeBookingId, to, to, from, sqlNow());
  if (!rows.length) return { rooms: 0, night: null };
  const end = to || rows.reduce((m, r) => (r.check_out > m ? r.check_out : m), from);
  let best = { rooms: 0, night: null };
  for (let night = from; night < end; night = addDays(night, 1)) {
    let used = 0;
    for (const r of rows) if (r.check_in <= night && r.check_out > night) used += r.rooms;
    if (used > best.rooms) best = { rooms: used, night };
  }
  return best;
}

/** Rooms of a type still free for every night in [checkIn, checkOut). */
function roomsAvailable(roomTypeId, checkIn, checkOut, excludeBookingId = 0) {
  const type = db.prepare('SELECT total_rooms FROM room_types WHERE id = ?').get(roomTypeId);
  if (!type) return 0;
  const used = maxRoomsBooked(roomTypeId, checkIn, checkOut, excludeBookingId).rooms;
  return Math.max(0, type.total_rooms - used);
}

function expireStaleHolds() {
  return db
    .prepare(
      `UPDATE bookings SET status = 'expired', updated_at = datetime('now')
       WHERE status = 'pending_payment' AND hold_expires_at <= ?`
    )
    .run(sqlNow()).changes;
}

function parseRoomType(row) {
  if (!row) return row;
  let amenities = [];
  try { amenities = JSON.parse(row.amenities); } catch { /* ignore */ }
  return { ...row, amenities, active: !!row.active };
}

module.exports = {
  db,
  isValidDate,
  todayLocal,
  nightsBetween,
  addDays,
  newReference,
  sqlNow,
  roomsAvailable,
  maxRoomsBooked,
  holdsInventory,
  expireStaleHolds,
  parseRoomType,
};
