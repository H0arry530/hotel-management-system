import { createApp, type AppOptions } from './app.js';
import type { Config } from './config.js';
import { createContext, type AppContext } from './context.js';
import { seedDatabase } from './setup.js';

/** Builds a ready-to-serve app: services, sample rooms, staff, and (in demo mode) sample bookings. */
export function bootstrap(config: Config, options: AppOptions = {}) {
  const ctx: AppContext = createContext(config);
  seedDatabase(ctx);
  return { ctx, app: createApp(ctx, options) };
}
