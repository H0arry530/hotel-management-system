// The HTTP client both apps use. Every call goes through `request`, which throws ApiError
// with the server's readable message on failure.
import type { ApiErrorBody, SiteConfig } from '../types.js';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: Partial<ApiErrorBody> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type Query = Record<string, string | number | undefined | null>;

function withQuery(path: string, query?: Query) {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export async function request<T>(
  path: string,
  {
    method = 'GET',
    body,
    query,
    signal,
  }: { method?: string; body?: unknown; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(withQuery(`/api${path}`, query), {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError('Could not reach the server. Please check your connection and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const errorBody = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(errorBody.error || 'Something went wrong. Please try again.', res.status, errorBody);
  }
  return data as T;
}

/** Hotel details and site settings (public). */
export const getSiteConfig = (signal?: AbortSignal) => request<SiteConfig>('/config', { signal });
