import { useQueryClient } from '@tanstack/react-query';
import {
  BedDouble,
  BrushCleaning,
  CalendarDays,
  ChartColumn,
  HandCoins,
  Package,
  ShoppingCart,
  LayoutDashboard,
  LogOut,
  Mail,
  Plus,
  RotateCcw,
  Settings2,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type ComponentType } from 'react';
import { NavLink, Outlet } from 'react-router';
import { can, STAFF_ROLE_LABELS, type Permission, type SessionStaff } from '@grandhaven/shared';
import { ApiError, useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Button, cn, Dialog, Spinner } from '@grandhaven/shared/ui';
import { LoginPage } from './LoginPage';
import { adminKeys, useLogout, useResetDemo, useRooms, useSession, useStats } from './queries';

interface NavItem {
  to: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  permission: Permission;
  end?: boolean;
  badge?: number;
  badgeLabel?: string;
}

/** The staff app: shows the login screen until there is a session, then the shell. */
export default function AdminLayout() {
  const session = useSession();
  useLogoutOnExpiredSession();

  if (session.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas-50">
        <Spinner label="Loading" className="size-8 text-accent-500" />
      </div>
    );
  }
  const staff = session.data?.staff;
  if (!staff) return <LoginPage />;
  return <AdminShell staff={staff} />;
}

/** When any request comes back 401 (session expired or account switched off), re-check the session. */
function useLogoutOnExpiredSession() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        const { error } = event.query.state;
        if (error instanceof ApiError && error.status === 401 && event.query.queryKey[1] !== 'me') {
          void queryClient.invalidateQueries({ queryKey: adminKeys.me });
        }
      }),
    [queryClient],
  );
}

function AdminShell({ staff }: { staff: SessionStaff }) {
  const config = useSiteConfig();
  const stats = useStats(can(staff.role, 'dashboard.view'));
  // Only fetch what this role may see (the badge counts come from these).
  const rooms = useRooms(can(staff.role, 'rooms.view'));
  const logout = useLogout();
  const toClean = rooms.data?.rooms.filter((r) => r.active && r.housekeeping === 'dirty').length ?? 0;
  const unread = stats.data?.unreadMessages ?? 0;

  const items: NavItem[] = (
    [
      { to: '/', label: 'Dashboard', Icon: LayoutDashboard, permission: 'dashboard.view', end: true },
      { to: '/bookings', label: 'Bookings', Icon: CalendarDays, permission: 'bookings.view', end: true },
      { to: '/bookings/new', label: 'New booking', Icon: Plus, permission: 'bookings.manage' },
      {
        to: '/rooms',
        label: 'Room board',
        Icon: BrushCleaning,
        permission: 'rooms.view',
        badge: toClean,
        badgeLabel: 'to clean',
      },
      { to: '/inventory', label: 'Inventory', Icon: Package, permission: 'inventory.view' },
      { to: '/sales', label: 'Sales', Icon: ShoppingCart, permission: 'sales.view' },
      {
        to: '/remittances',
        label: 'Remittances',
        Icon: HandCoins,
        permission: 'remittances.submit',
        badge: stats.data?.remittancesPending,
        badgeLabel: 'awaiting check',
      },
      { to: '/finance', label: 'Finance', Icon: ChartColumn, permission: 'finance.view' },
      { to: '/setup', label: 'Rooms & rates', Icon: BedDouble, permission: 'rooms.manage' },
      { to: '/staff', label: 'Staff', Icon: Users, permission: 'staff.manage' },
      {
        to: '/messages',
        label: 'Messages',
        Icon: Mail,
        permission: 'messages.view',
        badge: unread,
        badgeLabel: 'unread',
      },
    ] satisfies NavItem[]
  ).filter(
    (item) =>
      can(staff.role, item.permission) ||
      // Reviewers see remittances even though they don't hand any in.
      (item.to === '/remittances' && can(staff.role, 'remittances.review')),
  );

  const actions = (compact: boolean) => (
    <>
      {config?.demo && can(staff.role, 'demo.reset') && <ResetDemoButton compact={compact} />}
      <Button variant="accent" size="sm" onClick={() => logout.mutate()} loading={logout.isPending}>
        <LogOut className="size-4" />
        <span className={compact ? 'sr-only' : undefined}>Log out</span>
      </Button>
    </>
  );

  return (
    <div className="min-h-dvh bg-canvas-50 lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="bg-deep-900 text-canvas-100 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-center justify-between gap-4 px-5 py-5 lg:block lg:px-6 lg:py-8">
          <div>
            <p className="font-display text-2xl leading-tight">{config?.hotel.name ?? 'Hotel'}</p>
            <p className="text-xs tracking-[0.2em] text-accent-300 uppercase">Staff</p>
          </div>
          <div className="flex gap-2 lg:hidden">{actions(true)}</div>
        </div>
        <nav aria-label="Staff" className="relative overflow-x-auto px-3 pb-3 lg:flex-1 lg:px-4">
          <ul className="flex gap-1 lg:flex-col">
            {items.map((item) => (
              <li key={item.to}>
                <StaffNavLink item={item} />
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden flex-col gap-3 p-6 lg:flex">
          <SignedInAs staff={staff} />
          {actions(false)}
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        {config?.demo && (
          <p className="mb-6 rounded-2xl bg-accent-300/40 px-4 py-2.5 text-xs text-ink">
            Demo: signed in as <b>{staff.name}</b> ({STAFF_ROLE_LABELS[staff.role]}). Changes are shared with other
            visitors and reset every {config.demoResetHours ?? 24} hours.
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}

function SignedInAs({ staff }: { staff: SessionStaff }) {
  return (
    <div className="rounded-2xl bg-white/5 px-4 py-3 text-sm">
      <p className="font-semibold text-white">{staff.name}</p>
      <p className="text-xs text-canvas-100/70">{STAFF_ROLE_LABELS[staff.role]}</p>
    </div>
  );
}

function StaffNavLink({ item }: { item: NavItem }) {
  const { to, label, Icon, end, badge, badgeLabel } = item;
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'relative flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
          isActive ? 'text-ink' : 'text-canvas-100/75 hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="staff-nav-active"
              className="absolute inset-0 rounded-xl bg-white"
              transition={{ type: 'spring', stiffness: 400, damping: 34 }}
            />
          )}
          <Icon className="relative size-4" />
          <span className="relative">{label}</span>
          {badge ? (
            <span className="relative ml-auto rounded-full bg-danger px-2 py-0.5 text-xs font-semibold text-white">
              <span aria-hidden>{badge}</span>
              <span className="sr-only">
                , {badge} {badgeLabel}
              </span>
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

function ResetDemoButton({ compact }: { compact: boolean }) {
  const [open, setOpen] = useState(false);
  const reset = useResetDemo();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="text-canvas-100 hover:bg-white/10"
        onClick={() => {
          reset.reset();
          setOpen(true);
        }}
      >
        <Settings2 className="size-4" />
        <span className={compact ? 'sr-only' : undefined}>Reset demo data</span>
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Reset the demo data?"
        description="Every booking, room, staff account and message goes back to the sample data. Other visitors will see the reset too."
      >
        {reset.error && (
          <Alert tone="error" className="mb-4">
            {reset.error.message}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep my changes
          </Button>
          <Button
            variant="danger"
            loading={reset.isPending}
            onClick={() => reset.mutate(undefined, { onSuccess: () => setOpen(false) })}
          >
            <RotateCcw className="size-4" /> Reset
          </Button>
        </div>
      </Dialog>
    </>
  );
}
