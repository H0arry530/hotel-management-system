// Vercel serverless function: every /api/* request is routed here (see vercel.json).
// The React app is served by Vercel's CDN from dist/client.
import { bootstrap } from '../src/server/bootstrap.js';
import { loadConfig } from '../src/server/config.js';

const { app } = bootstrap(loadConfig());

export default app;
