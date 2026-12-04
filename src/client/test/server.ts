// MSW: answers the UI's API calls in tests. Override per test with server.use(...).
import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';
import { rooms, siteConfig } from './fixtures';

export const handlers = [
  http.get('/api/config', () => HttpResponse.json(siteConfig)),
  http.get('/api/rooms', () => HttpResponse.json({ nights: 2, rooms })),
];

export const server = setupServer(...handlers);
export { http, HttpResponse };
