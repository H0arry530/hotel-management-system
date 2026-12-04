// Starts the embedded Postgres once per test file, before the tests (it takes a few seconds).
import { beforeAll } from 'vitest';
import { freshDb } from './harness.js';

beforeAll(async () => {
  await freshDb();
}, 120_000);
