import { createApp, type AppOptions } from './app.js';
import type { Config } from './config.js';
import { createContext, type AppContext } from './context.js';
import { seedDemoData } from './demo.js';
import { seedRoomTypes } from './seed.js';

/** Builds a ready-to-serve app: services, sample rooms, and (in demo mode) sample bookings. */
export function bootstrap(config: Config, options: AppOptions = {}) {
  const ctx: AppContext = createContext(config);
  seedRoomTypes(ctx.db);
  if (config.demo) seedDemoData(ctx);
  return { ctx, app: createApp(ctx, options) };
}
