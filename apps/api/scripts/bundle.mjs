// Bundles the API into single files with esbuild:
//   dist/server.mjs   `npm start` (a normal Node server)
//   dist/vercel.mjs   the Vercel serverless function (default export: the Express app)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function bundleApi(entry, outfile) {
  await build({
    entryPoints: [path.join(root, 'src', entry)],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    sourcemap: true,
    legalComments: 'none',
    // pg-native is an optional add-on pg never needs here. The embedded Postgres loads its
    // WebAssembly files from its own folder, so it stays a separate package (see vercel-output).
    external: ['pg-native', '@electric-sql/pglite'],
    logLevel: 'warning',
    // Some dependencies are CommonJS and call require(); give them one inside the ES module.
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    },
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await bundleApi('index.ts', path.join(root, 'dist/server.mjs'));
  await bundleApi('vercel.ts', path.join(root, 'dist/vercel.mjs'));
  console.log('API bundled: apps/api/dist/server.mjs, apps/api/dist/vercel.mjs');
}
