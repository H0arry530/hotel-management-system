// Vite + Vitest settings shared by the guest site and the staff app.
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export interface AppOptions {
  /** Test project name. */
  name: string;
  /** Dev server port. The API runs on 3000; both apps proxy /api to it. */
  port: number;
}

export function appConfig({ name, port }: AppOptions) {
  return defineConfig({
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
    // Static files to publish (favicon, robots.txt). Not "public/", so stray files there are never published.
    publicDir: 'static',
    server: { port, strictPort: true, proxy: { '/api': 'http://localhost:3000' } },
    preview: { port: port + 100, proxy: { '/api': 'http://localhost:3000' } },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rolldownOptions: {
        output: {
          // Long-lived vendor chunks: they change less often than the app, so browsers keep them cached.
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/, priority: 30 },
              {
                name: 'animation',
                test: /node_modules[\\/](gsap|@gsap|motion|motion-dom|motion-utils|framer-motion)[\\/]/,
                priority: 20,
              },
              { name: 'vendor', test: /node_modules[\\/]/, priority: 10 },
            ],
          },
        },
      },
    },
    test: {
      name,
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['src/test/setup.ts'],
      css: false,
      // The first render in a file loads React, Motion and friends into jsdom, which can be slow.
      testTimeout: 15_000,
    },
  });
}
