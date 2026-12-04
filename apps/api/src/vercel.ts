// Entry point for the serverless function on Vercel (see scripts/vercel-output.mjs).
// The app is built once per instance. If that fails (say the database is briefly unreachable),
// requests get a 503 and the next one tries again, instead of the instance crashing.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { bootstrap } from './bootstrap.js';
import { loadConfig } from './config.js';

type Ready = Awaited<ReturnType<typeof bootstrap>>;
let ready: Promise<Ready> | null = null;

function getApp(): Promise<Ready> {
  ready ??= bootstrap(loadConfig()).catch((err: unknown) => {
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
