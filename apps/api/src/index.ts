// Server entry point: `npm start` (built) or `npm run dev` (watch mode).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { bootstrap } from './bootstrap.js';
import { ConfigError, loadConfig, type Config } from './config.js';

// Settings: apps/api/.env, or the .env at the repo root.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: [path.resolve('.env'), path.resolve(here, '../../../.env')], quiet: true });

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(`Refusing to start.\n${err.message}`);
    process.exit(1);
  }
  throw err;
}

// When the guest site has been built, serve it too (one-server hosting). The staff app is
// built and hosted separately (see README).
const { app, ctx } = await bootstrap(config, { staticDir: path.resolve(here, '../../web/dist') });

setInterval(() => {
  ctx.inventory
    .expireStaleHolds(ctx.db)
    .then((n) => n && console.log(`Released ${n} unpaid booking hold(s).`))
    .catch((err: unknown) => console.error('Could not release holds:', err));
}, 60_000).unref();

app.listen(config.port, () => {
  console.log(`${config.hotel.name} API is running at http://localhost:${config.port}`);
  console.log(config.databaseUrl ? 'Database: DATABASE_URL' : `Database: embedded (${config.dataDir ?? 'in memory'})`);
  if (config.demo) {
    console.log(`DEMO MODE: sample data (resets every ${config.demoResetHours}h), simulated payments, no email.`);
    for (const s of config.demoStaff) console.log(`  ${s.role} login: ${s.email} / ${s.password}`);
    return;
  }
  console.log(`Staff app login: ${config.admin.email}`);
  if (config.paymentSimulator) {
    console.log('Using the payment SIMULATOR (development only): no real payments are taken.');
  } else if (!config.paystack.secretKey) {
    console.log(
      'PAYSTACK_SECRET_KEY is not set: online payment will fail. Set it, or PAYMENT_SIMULATOR=true for testing.',
    );
  }
});
