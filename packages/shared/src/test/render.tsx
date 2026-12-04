import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

/**
 * Renders UI inside a fresh query client and an in-memory router.
 * Pass `routes` to test navigation, or just an element to render at `path`.
 */
export function renderWithProviders(
  ui: ReactElement | null,
  { path = '/', routes, url = path }: { path?: string; routes?: RouteObject[]; url?: string } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(
    routes ?? [
      { path, element: ui },
      { path: '*', element: <p>Elsewhere</p> },
    ],
    {
      initialEntries: [url],
    },
  );
  const user = userEvent.setup();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...result, user, router, queryClient };
}
