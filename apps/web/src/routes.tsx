import type { RouteObject } from 'react-router';
import { SiteLayout } from './components/layout/SiteLayout';
import { RouteError } from './pages/RouteError';
import { NotFoundPage } from './pages/NotFoundPage';
import { BookingPage } from './features/booking/BookingPage';
import { HomePage } from './features/home/HomePage';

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
];
