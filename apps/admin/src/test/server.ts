// MSW: answers the staff app's API calls in tests, logged in as a manager by default.
// Override per test with server.use(...).
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { rooms, sessionStaff, siteConfig, stats } from './fixtures';

export const handlers = [
  http.get('/api/config', () => HttpResponse.json(siteConfig)),
  http.get('/api/admin/me', () => HttpResponse.json({ staff: sessionStaff('manager') })),
  http.get('/api/admin/stats', () => HttpResponse.json(stats)),
  http.get('/api/admin/bookings', () => HttpResponse.json({ bookings: [] })),
  http.get('/api/admin/rooms', () => HttpResponse.json({ rooms })),
];

export const server = setupServer(...handlers);
export { http, HttpResponse };
