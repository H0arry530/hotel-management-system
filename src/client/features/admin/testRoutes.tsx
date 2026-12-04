// Test-only: the admin route tree without lazy loading.
import type { RouteObject } from 'react-router';
import AdminLayout from './AdminLayout';
import BookingsPage from './BookingsPage';
import DashboardPage from './DashboardPage';
import MessagesPage from './MessagesPage';
import NewBookingPage from './NewBookingPage';
import RoomsPage from './RoomsPage';

export const adminTestRoutes: RouteObject[] = [
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'bookings', element: <BookingsPage /> },
      { path: 'new', element: <NewBookingPage /> },
      { path: 'rooms', element: <RoomsPage /> },
      { path: 'messages', element: <MessagesPage /> },
    ],
  },
  { path: '*', element: <p>Elsewhere</p> },
];
