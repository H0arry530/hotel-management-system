import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export const siteConfigQuery = {
  queryKey: ['config'] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) => api.config(signal),
  staleTime: Infinity,
};

/** Hotel details and site settings. Undefined until loaded. */
export function useSiteConfig() {
  return useQuery(siteConfigQuery).data;
}
