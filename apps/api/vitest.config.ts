import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'api',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    // Password hashing (scrypt) is slow by design; some tests log in many times.
    testTimeout: 20_000,
  },
});
