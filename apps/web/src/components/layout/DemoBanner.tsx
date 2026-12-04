import { useSiteConfig } from '@grandhaven/shared/client';

export function DemoBanner() {
  const config = useSiteConfig();
  if (!config?.demo) return null;
  return (
    <div className="no-print bg-deep-900 px-4 py-2 text-center text-xs font-medium text-canvas-200">
      Demo site: bookings and payments are simulated, no emails are sent, and the data resets every{' '}
      {config.demoResetHours === 1 ? 'hour' : `${config.demoResetHours ?? 24} hours`}.
    </div>
  );
}
