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
const { app, ctx } = bootstrap(config, { staticDir: path.resolve(here, '../../web/dist') });

setInterval(() => {
  const n = ctx.inventory.expireStaleHolds();
  if (n) console.log(`Released ${n} unpaid booking hold(s).`);
}, 60_000).unref();

app.listen(config.port, () => {
  console.log(`${config.hotel.name} API is running at http://localhost:${config.port}`);
  if (config.demo) {
    console.log(
      `DEMO MODE: sample data in memory (resets every ${config.demoResetHours}h and on restart), simulated payments, no email.`,
    );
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
