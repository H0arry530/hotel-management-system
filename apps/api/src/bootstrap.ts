import { createApp, type AppOptions } from './app.js';
import type { Config } from './config.js';
import { createContext } from './context.js';
import { seedDatabase } from './setup.js';

/** Builds a ready-to-serve app: database, services, sample rooms, staff, and (in demo mode) sample data. */
export async function bootstrap(config: Config, options: AppOptions = {}) {
  const ctx = await createContext(config);
  await seedDatabase(ctx);
  return { ctx, app: createApp(ctx, options) };
}
