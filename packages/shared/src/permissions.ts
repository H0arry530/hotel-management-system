// What each staff role may do. The API enforces this on every request; the staff app
// uses the same table to decide which pages and buttons to show.
import type { StaffRole } from './constants.js';

export const PERMISSIONS = {
  /** Dashboard figures: occupancy, revenue, arrivals. */
  'dashboard.view': ['manager', 'reception'],
  /** See bookings and guest details. */
  'bookings.view': ['manager', 'reception'],
  /** Create walk-ins, take payments, cancel, check in and out. */
  'bookings.manage': ['manager', 'reception'],
  /** The room board (status of every room). */
  'rooms.view': ['manager', 'reception', 'housekeeping'],
  /** Mark rooms clean, dirty, inspected or out of order. */
  'housekeeping.update': ['manager', 'reception', 'housekeeping'],
  /** Room types, rates and room numbers. */
  'rooms.manage': ['manager'],
  /** Messages from the website's contact form. */
  'messages.view': ['manager', 'reception'],
  /** Staff accounts and roles. */
  'staff.manage': ['manager'],
  /** Put the demo's sample data back. */
  'demo.reset': ['manager'],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: StaffRole | null | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly StaffRole[]).includes(role);
}
