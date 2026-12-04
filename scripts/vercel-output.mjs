// Writes a Vercel "Build Output API" folder (.vercel/output) for one app, after `vite build`.
// Vercel deploys that folder as-is, so what runs there is exactly what this script produces.
//
//   node ../../scripts/vercel-output.mjs web     guest site + the API as a serverless function at /api
//   node ../../scripts/vercel-output.mjs admin   staff app; /api is proxied to the guest site's API
//
// The staff app needs API_ORIGIN (e.g. https://grandhaven.vercel.app): set it in that Vercel
// project's environment variables. Proxying keeps the login cookie on the staff app's own domain.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = process.argv[2];
if (app !== 'web' && app !== 'admin') {
  console.error('Usage: vercel-output.mjs <web|admin>');
  process.exit(1);
}

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(repo, 'apps', app);
const dist = path.join(appDir, 'dist');
const out = path.join(appDir, '.vercel', 'output');

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`apps/${app}/dist is missing: run "vite build" first.`);
  process.exit(1);
}

// The staff app proxies /api to the guest site; check where to before writing anything.
const origin = (process.env.API_ORIGIN ?? '').replace(/\/+$/, '');
if (app === 'admin' && !/^https?:\/\/[^/]+$/.test(origin)) {
  console.error(
    'API_ORIGIN is not set (or is not like https://your-site.vercel.app).\n' +
      "Set it to the guest site's address in the staff app's Vercel project settings.",
  );
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.cpSync(dist, path.join(out, 'static'), { recursive: true });

const securityHeaders = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  ...(app === 'admin' ? { 'x-robots-tag': 'noindex, nofollow' } : {}),
};

let apiRoute;
if (app === 'web') {
  // The API, bundled into one file, as a Node.js serverless function served at /api.
  const { bundleApi } = await import(path.join(repo, 'apps/api/scripts/bundle.mjs'));
  const fn = path.join(out, 'functions', 'api.func');
  await bundleApi('vercel.ts', path.join(fn, 'index.mjs'));
  // The embedded Postgres, used when DATABASE_URL is not set (demo without Neon). Only its
  // runtime files: no extension archives, type definitions or source maps.
  const pglite = path.join(repo, 'node_modules/@electric-sql/pglite');
  const target = path.join(fn, 'node_modules/@electric-sql/pglite');
  fs.cpSync(pglite, target, {
    recursive: true,
    filter: (src) => !/\.(tar\.gz|d\.ts|d\.cts|map)$/.test(src) && !src.includes(`${path.sep}src${path.sep}`),
  });
  fs.writeFileSync(
    path.join(fn, '.vc-config.json'),
    JSON.stringify(
      { runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 },
      null,
      2,
    ),
  );
  apiRoute = { src: '^/api(?:/.*)?$', dest: '/api' };
} else {
  apiRoute = { src: '^/api(/.*)?$', dest: `${origin}/api$1` };
}

const config = {
  version: 3,
  routes: [
    { src: '^/assets/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '^/(.*)$', headers: securityHeaders, continue: true },
    apiRoute,
    { handle: 'filesystem' },
    // Single-page app: every other path is handled by React Router.
    { src: '^/(.*)$', dest: '/index.html' },
  ],
};
fs.writeFileSync(path.join(out, 'config.json'), JSON.stringify(config, null, 2));
console.log(
  `Wrote apps/${app}/.vercel/output (${app === 'web' ? 'site + API function' : `site, /api -> ${apiRoute.dest}`})`,
);
