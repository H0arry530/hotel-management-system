import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { can, type Permission, type StaffRole } from '@grandhaven/shared';
import { useStaff } from './queries';

/**
 * Shows the page only to roles that may use it. (The API refuses the data anyway; this keeps
 * people from landing on a page that can only show errors.)
 */
export function RequirePermission({
  permission,
  children,
}: {
  /** One permission, or several (any of them is enough). */
  permission: Permission | Permission[];
  children: ReactNode;
}) {
  const staff = useStaff();
  const needed = Array.isArray(permission) ? permission : [permission];
  if (!needed.some((p) => can(staff?.role, p))) {
    return (
      <div className="rounded-3xl bg-white p-10 text-center ring-1 ring-ink/5">
        <h1 className="text-3xl font-semibold">Not available</h1>
        <p className="mt-2 text-muted">Your role does not include this page. Ask a manager if you need it.</p>
      </div>
    );
  }
  return children;
}

/** Each role's main page when it has no dashboard. */
const HOME_FOR: Partial<Record<StaffRole, string>> = {
  housekeeping: '/rooms',
  storekeeper: '/inventory',
  purchaser: '/inventory',
  bar: '/sales',
  restaurant: '/sales',
};

/** The first page: the dashboard, or the role's main page for roles without dashboard access. */
export function HomeRedirect({ dashboard }: { dashboard: ReactNode }) {
  const staff = useStaff();
  if (can(staff?.role, 'dashboard.view')) return dashboard;
  return <Navigate to={(staff && HOME_FOR[staff.role]) ?? '/rooms'} replace />;
}
