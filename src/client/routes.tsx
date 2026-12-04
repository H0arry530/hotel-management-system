import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { SiteLayout } from './components/layout/SiteLayout';
import { RouteError } from './pages/RouteError';
import { NotFoundPage } from './pages/NotFoundPage';
import { BookingPage } from './features/booking/BookingPage';
import { HomePage } from './features/home/HomePage';

// The admin area is loaded only when someone opens it, so guests never download it.
const admin = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default });

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: SiteLayout,
    errorElement: <RouteError />,
    children: [
      { index: true, Component: HomePage },
      { path: 'booking', Component: BookingPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
  {
    path: '/admin',
    errorElement: <RouteError />,
    lazy: admin(() => import('./features/admin/AdminLayout')),
    children: [
      { index: true, lazy: admin(() => import('./features/admin/DashboardPage')) },
      { path: 'bookings', lazy: admin(() => import('./features/admin/BookingsPage')) },
      { path: 'new', lazy: admin(() => import('./features/admin/NewBookingPage')) },
      { path: 'rooms', lazy: admin(() => import('./features/admin/RoomsPage')) },
      { path: 'messages', lazy: admin(() => import('./features/admin/MessagesPage')) },
    ],
  },
];
