import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { can, type Permission } from '@grandhaven/shared';
import { useStaff } from './queries';

/**
 * Shows the page only to roles that may use it. (The API refuses the data anyway; this keeps
 * people from landing on a page that can only show errors.)
 */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const staff = useStaff();
  if (!can(staff?.role, permission)) {
    return (
      <div className="rounded-3xl bg-white p-10 text-center ring-1 ring-ink/5">
        <h1 className="text-3xl font-semibold">Not available</h1>
        <p className="mt-2 text-muted">Your role does not include this page. Ask a manager if you need it.</p>
      </div>
    );
  }
  return children;
}

/** The first page: the dashboard, or the room board for roles without dashboard access. */
export function HomeRedirect({ dashboard }: { dashboard: ReactNode }) {
  const staff = useStaff();
  return can(staff?.role, 'dashboard.view') ? dashboard : <Navigate to="/rooms" replace />;
}
