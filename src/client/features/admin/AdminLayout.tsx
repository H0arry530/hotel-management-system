import { useQueryClient } from '@tanstack/react-query';
import { BedDouble, CalendarDays, ExternalLink, LayoutDashboard, LogOut, Mail, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, type ComponentType } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { adminKeys, useLogout, useSession, useStats } from './api';
import { LoginPage } from './LoginPage';

interface NavItem {
  to: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  end?: boolean;
  badge?: number;
}

/** Admin area: shows the login screen until there is a session, then the dashboard shell. */
export default function AdminLayout() {
  const session = useSession();
  useLogoutOnExpiredSession();

  if (session.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center bg-sand-50">
        <Spinner label="Loading" className="size-8 text-brass-500" />
      </div>
    );
  }
  if (!session.data?.loggedIn) return <LoginPage />;
  return <AdminShell />;
}

/** When any admin request comes back 401 (session expired), re-check the session so the login screen shows. */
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

function AdminShell() {
  const config = useSiteConfig();
  const stats = useStats();
  const logout = useLogout();
  const unread = stats.data?.unreadMessages ?? 0;

  const items: NavItem[] = [
    { to: '/admin', label: 'Dashboard', Icon: LayoutDashboard, end: true },
    { to: '/admin/bookings', label: 'Bookings', Icon: CalendarDays },
    { to: '/admin/new', label: 'New booking', Icon: Plus },
    { to: '/admin/rooms', label: 'Rooms & rates', Icon: BedDouble },
    { to: '/admin/messages', label: 'Messages', Icon: Mail, badge: unread },
  ];

  return (
    <div className="min-h-dvh bg-sand-50 lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="bg-forest-900 text-sand-100 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-center justify-between gap-4 px-5 py-5 lg:block lg:px-6 lg:py-8">
          <div>
            <p className="font-display text-2xl leading-tight">{config?.hotel.name ?? 'Hotel'}</p>
            <p className="text-xs tracking-[0.2em] text-brass-300 uppercase">Back office</p>
          </div>
          <div className="flex gap-2 lg:hidden">
            <ShellActions onLogout={() => logout.mutate()} loggingOut={logout.isPending} compact />
          </div>
        </div>
        <nav aria-label="Admin" className="overflow-x-auto px-3 pb-3 lg:flex-1 lg:px-4">
          <ul className="flex gap-1 lg:flex-col">
            {items.map((item) => (
              <li key={item.to}>
                <AdminNavLink item={item} />
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden flex-col gap-2 p-6 lg:flex">
          <ShellActions onLogout={() => logout.mutate()} loggingOut={logout.isPending} />
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <Outlet />
      </main>
    </div>
  );
}

function AdminNavLink({ item }: { item: NavItem }) {
  const { to, label, Icon, end, badge } = item;
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'relative flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
          isActive ? 'text-ink' : 'text-sand-100/75 hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="admin-nav-active"
              className="absolute inset-0 rounded-xl bg-brass-400"
              transition={{ type: 'spring', stiffness: 400, damping: 34 }}
            />
          )}
          <Icon className="relative size-4" />
          <span className="relative">{label}</span>
          {badge ? (
            <span className="relative ml-auto rounded-full bg-danger px-2 py-0.5 text-xs font-semibold text-white">
              <span aria-hidden>{badge}</span>
              <span className="sr-only">, {badge} unread</span>
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

function ShellActions({
  onLogout,
  loggingOut,
  compact = false,
}: {
  onLogout: () => void;
  loggingOut: boolean;
  compact?: boolean;
}) {
  return (
    <>
      <Link
        to="/"
        target="_blank"
        className="inline-flex items-center justify-center gap-2 rounded-full border border-white/25 px-3.5 py-2 text-sm font-medium text-sand-100 hover:bg-white/10"
      >
        <ExternalLink className="size-4" />
        <span className={compact ? 'sr-only' : undefined}>View site</span>
      </Link>
      <Button variant="accent" size="sm" onClick={onLogout} loading={loggingOut}>
        <LogOut className="size-4" />
        <span className={compact ? 'sr-only' : undefined}>Log out</span>
      </Button>
    </>
  );
}
