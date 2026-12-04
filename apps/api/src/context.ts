// Builds the app's services from a config. Tests pass overrides (a fake mailer or payment
// gateway, a fixed clock) to control the outside world.
import { createAuth, type Auth } from './auth.js';
import { createBookingService, type BookingService } from './bookings.js';
import type { Config } from './config.js';
import { openDatabase, type DB } from './db.js';
import { createInventory, type Inventory } from './inventory.js';
import { createMailer, type Mailer } from './mailer.js';
import { createPaystackGateway, createSimulatedGateway, type PaymentGateway } from './payments.js';
import { createDemoControl, type DemoControl } from './setup.js';

export interface AppContext {
  config: Config;
  db: DB;
  now: () => Date;
  inventory: Inventory;
  mailer: Mailer;
  payments: PaymentGateway;
  bookings: BookingService;
  auth: Auth;
  /** Demo mode only: resets the sample data. */
  demo: DemoControl | null;
}

export interface ContextOverrides {
  db?: DB;
  now?: () => Date;
  mailer?: Mailer;
  payments?: PaymentGateway;
}

export function createContext(config: Config, overrides: ContextOverrides = {}): AppContext {
  const db = overrides.db ?? openDatabase(config.dbPath);
  const now = overrides.now ?? (() => new Date());
  const inventory = createInventory(db, now);
  const mailer = overrides.mailer ?? createMailer(config);
  const payments =
    overrides.payments ??
    (config.paymentSimulator
      ? createSimulatedGateway()
      : createPaystackGateway(config.paystack.secretKey, config.hotel.currency));
  const bookings = createBookingService({ db, config, inventory, mailer, payments, now });
  return {
    config,
    db,
    now,
    inventory,
    mailer,
    payments,
    bookings,
    auth: createAuth(config, db, now),
    demo: config.demo ? createDemoControl({ db, config, now }) : null,
  };
}
