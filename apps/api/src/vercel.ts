// Entry point for the serverless function on Vercel (see scripts/vercel-output.mjs).
// The app is built once per instance. If that fails (say the database is briefly unreachable),
// requests get a 503 and the next one tries again, instead of the instance crashing.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { bootstrap } from './bootstrap.js';
import { loadConfig } from './config.js';
import { isConnectionError } from './db.js';

type Ready = Awaited<ReturnType<typeof bootstrap>>;
let ready: Promise<Ready> | null = null;

/** Builds the app, trying again a couple of times if the database connection breaks (e.g. it was asleep). */
async function start(): Promise<Ready> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await bootstrap(loadConfig());
    } catch (err) {
      if (attempt >= 3 || !isConnectionError(err)) throw err;
      console.warn(`Database connection broke during startup (attempt ${attempt}); retrying.`);
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}

function getApp(): Promise<Ready> {
  ready ??= start().catch((err: unknown) => {
    ready = null;
    throw err;
  });
  return ready;
}

// Start connecting as soon as the instance boots.
getApp().catch((err: unknown) => console.error('Startup failed:', err));

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  let app: Ready['app'];
  try {
    ({ app } = await getApp());
  } catch (err) {
    console.error('Startup failed:', err);
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: 'The service is unavailable for a moment. Please try again.' }));
    return;
  }
  app(req, res);
}
