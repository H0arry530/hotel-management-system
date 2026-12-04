import { renderWithProviders } from '@grandhaven/shared/test/render';
import type { StaffRole } from '@grandhaven/shared';
import { routes } from '../routes';
import { sessionStaff } from './fixtures';
import { http, HttpResponse, server } from './server';

/**
 * Renders the whole staff app at `url`, logged in with `role` (logged out with null). Pass
 * 'as set' to keep a /api/admin/me handler the test installed itself.
 */
export function renderAdmin(url = '/', role: StaffRole | null | 'as set' = 'manager') {
  if (role !== 'as set') {
    server.use(http.get('/api/admin/me', () => HttpResponse.json({ staff: role ? sessionStaff(role) : null })));
  }
  return renderWithProviders(null, { routes, url });
}

/** Records JSON bodies sent to the API, keyed by "METHOD path". Call reset() in beforeEach. */
export function createRecorder() {
  let sent: Record<string, unknown[]> = {};
  return {
    get sent() {
      return sent;
    },
    reset() {
      sent = {};
    },
    async record(method: string, request: Request) {
      const key = `${method} ${new URL(request.url).pathname}`;
      (sent[key] ??= []).push(await request.json());
    },
  };
}
