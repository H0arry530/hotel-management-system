import type { RouteObject } from 'react-router';
import AdminLayout from './features/AdminLayout';
import BookingsPage from './features/BookingsPage';
import DashboardPage from './features/DashboardPage';
import FinancePage from './features/FinancePage';
import InventoryPage from './features/InventoryPage';
import MessagesPage from './features/MessagesPage';
import NewBookingPage from './features/NewBookingPage';
import RemittancesPage from './features/RemittancesPage';
import { HomeRedirect, RequirePermission } from './features/RequirePermission';
import RoomBoardPage from './features/RoomBoardPage';
import SalesPage from './features/SalesPage';
import SetupPage from './features/SetupPage';
import StaffPage from './features/StaffPage';
import { NotFoundPage } from './NotFoundPage';
import { RouteError } from './RouteError';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AdminLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomeRedirect dashboard={<DashboardPage />} /> },
      {
        path: 'bookings',
        element: (
          <RequirePermission permission="bookings.view">
            <BookingsPage />
          </RequirePermission>
        ),
      },
      {
        path: 'bookings/new',
        element: (
          <RequirePermission permission="bookings.manage">
            <NewBookingPage />
          </RequirePermission>
        ),
      },
      {
        path: 'rooms',
        element: (
          <RequirePermission permission="rooms.view">
            <RoomBoardPage />
          </RequirePermission>
        ),
      },
      {
        path: 'setup',
        element: (
          <RequirePermission permission="rooms.manage">
            <SetupPage />
          </RequirePermission>
        ),
      },
      {
        path: 'inventory',
        element: (
          <RequirePermission permission="inventory.view">
            <InventoryPage />
          </RequirePermission>
        ),
      },
      {
        path: 'sales',
        element: (
          <RequirePermission permission="sales.view">
            <SalesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'remittances',
        element: (
          <RequirePermission permission={['remittances.submit', 'remittances.review']}>
            <RemittancesPage />
          </RequirePermission>
        ),
      },
      {
        path: 'finance',
        element: (
          <RequirePermission permission="finance.view">
            <FinancePage />
          </RequirePermission>
        ),
      },
      {
        path: 'staff',
        element: (
          <RequirePermission permission="staff.manage">
            <StaffPage />
          </RequirePermission>
        ),
      },
      {
        path: 'messages',
        element: (
          <RequirePermission permission="messages.view">
            <MessagesPage />
          </RequirePermission>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
