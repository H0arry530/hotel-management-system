// Builds the app's services from a config. Tests pass overrides (a database, a fake mailer or
// payment gateway, a fixed clock) to control the outside world.
import { createAuth, type Auth } from './auth.js';
import { createBookingService, type BookingService } from './bookings.js';
import type { Config } from './config.js';
import { openDatabase, type Db } from './db.js';
import { createInventory, type Inventory } from './inventory.js';
import { createMailer, type Mailer } from './mailer.js';
import { createMoneyService, type MoneyService } from './money.js';
import { createPaystackGateway, createSimulatedGateway, type PaymentGateway } from './payments.js';
import { createDemoControl, type DemoControl } from './setup.js';
import { createStockService, type StockService } from './stock.js';

export interface AppContext {
  config: Config;
  db: Db;
  now: () => Date;
  /** Room availability. */
  inventory: Inventory;
  /** Products, stock levels and the stock history. */
  stock: StockService;
  /** Remittances and the finance report. */
  money: MoneyService;
  mailer: Mailer;
  payments: PaymentGateway;
  bookings: BookingService;
  auth: Auth;
  /** Demo mode only: resets the sample data. */
  demo: DemoControl | null;
}

export interface ContextOverrides {
  db?: Db;
  now?: () => Date;
  mailer?: Mailer;
  payments?: PaymentGateway;
}

export async function createContext(config: Config, overrides: ContextOverrides = {}): Promise<AppContext> {
  const db =
    overrides.db ??
    (await openDatabase({ url: config.databaseUrl, dataDir: config.dataDir, poolSize: config.databasePoolSize }));
  const now = overrides.now ?? (() => new Date());
  const inventory = createInventory(now);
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
    stock: createStockService({ db, config, now }),
    money: createMoneyService({ db, config, now }),
    mailer,
    payments,
    bookings,
    auth: createAuth(config, db, now),
    demo: config.demo ? createDemoControl({ db, config, now }) : null,
  };
}
