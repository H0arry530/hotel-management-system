// What each staff role may do. The API enforces this on every request; the staff app
// uses the same table to decide which pages and buttons to show.
import { ROLE_DEPARTMENT, type Department, type StaffRole } from './constants.js';

export const PERMISSIONS = {
  /** Dashboard figures: occupancy, money, stock alerts, arrivals. */
  'dashboard.view': ['manager', 'reception', 'auditor'],
  /** See bookings and guest details. */
  'bookings.view': ['manager', 'reception', 'auditor'],
  /** Create walk-ins, take payments, cancel, check in and out. */
  'bookings.manage': ['manager', 'reception'],
  /** The room board (status of every room). */
  'rooms.view': ['manager', 'reception', 'housekeeping', 'auditor'],
  /** Mark rooms clean, dirty, inspected or out of order. */
  'housekeeping.update': ['manager', 'reception', 'housekeeping'],
  /** Room types, rates and room numbers. */
  'rooms.manage': ['manager'],
  /** Messages from the website's contact form. */
  'messages.view': ['manager', 'reception'],
  /** Stock levels and the stock history, in every location. */
  'inventory.view': ['manager', 'auditor', 'purchaser', 'storekeeper', 'bar', 'restaurant'],
  /** The product list: add products, set units, prices and reorder levels. */
  'inventory.manage': ['manager', 'purchaser', 'storekeeper'],
  /** Record stock bought into the store. */
  'inventory.purchase': ['manager', 'purchaser'],
  /** Issue stock from the store to the bar or restaurant. */
  'inventory.issue': ['manager', 'storekeeper'],
  /** Correct stock after a count, or write off breakage and waste. */
  'inventory.adjust': ['manager', 'storekeeper'],
  /** Record bar and restaurant sales (own department only, except managers). */
  'sales.record': ['manager', 'bar', 'restaurant'],
  /** See recorded sales (own department only for bar and restaurant). */
  'sales.view': ['manager', 'auditor', 'bar', 'restaurant'],
  /** Hand in a department's takings (own department only, except managers). */
  'remittances.submit': ['manager', 'reception', 'bar', 'restaurant'],
  /** Confirm or query remittances. */
  'remittances.review': ['manager', 'auditor'],
  /** Financial reports for every department. */
  'finance.view': ['manager', 'auditor'],
  /** Staff accounts and roles. */
  'staff.manage': ['manager'],
  /** Put the demo's sample data back. */
  'demo.reset': ['manager'],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: StaffRole | null | undefined, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly StaffRole[]).includes(role);
}

/**
 * Departments a staff member may record sales or remittances for, or see them for: every one
 * for managers and auditors, otherwise only their own.
 */
export function departmentsFor<D extends Department>(role: StaffRole | null | undefined, all: readonly D[]): D[] {
  if (!role) return [];
  if (role === 'manager' || role === 'auditor') return [...all];
  return all.filter((d) => d === ROLE_DEPARTMENT[role]);
}
