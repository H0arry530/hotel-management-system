// Entry point for the serverless function on Vercel (see scripts/vercel-output.mjs).
// One app per warm instance; in demo mode its data lives in that instance's memory.
import { bootstrap } from './bootstrap.js';
import { loadConfig } from './config.js';

const { app } = bootstrap(loadConfig());

export default app;
