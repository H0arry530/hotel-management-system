// Stock: products, where their units are, and every movement that put them there.
// Levels are never stored: they are summed from the movement history, so the history is
// always the full story of each number (bought in, issued, sold, written off).
import {
  STOCK_LOCATIONS,
  todayIn,
  type AdjustmentRequest,
  type InventoryItem,
  type InventoryResponse,
  type IssueRequest,
  type ItemRequest,
  type MovementKind,
  type PurchaseRequest,
  type SaleRequest,
  type StockLocation,
} from '@grandhaven/shared';
import type { Config } from './config.js';
import type { Db, ItemRow, MovementRow, SaleRow } from './db.js';
import { AppError } from './errors.js';

interface StockDeps {
  db: Db;
  config: Config;
  now: () => Date;
}

/** An item with its levels and lifetime totals, as summed from the history. */
export interface ItemWithLevels extends ItemRow {
  store: number;
  bar: number;
  restaurant: number;
  purchased: number;
  issued: number;
  sold: number;
  adjusted: number;
}

/** Units at a location: everything moved in minus everything moved out. */
const level = (loc: StockLocation) =>
  `COALESCE(SUM(CASE WHEN m.to_location = '${loc}' THEN m.quantity WHEN m.from_location = '${loc}' THEN -m.quantity ELSE 0 END), 0)::int AS ${loc}`;

const ITEM_SELECT = `SELECT i.*, ${STOCK_LOCATIONS.map(level).join(', ')},
    COALESCE(SUM(m.quantity) FILTER (WHERE m.kind = 'purchase'), 0)::int AS purchased,
    COALESCE(SUM(m.quantity) FILTER (WHERE m.kind = 'issue'), 0)::int AS issued,
    COALESCE(SUM(m.quantity) FILTER (WHERE m.kind = 'sale'), 0)::int AS sold,
    COALESCE(SUM(CASE WHEN m.kind = 'adjustment' AND m.to_location IS NOT NULL THEN m.quantity
                      WHEN m.kind = 'adjustment' THEN -m.quantity END), 0)::int AS adjusted
  FROM items i LEFT JOIN stock_movements m ON m.item_id = i.id`;

export function toInventoryItem(r: ItemWithLevels): InventoryItem {
  const total = r.store + r.bar + r.restaurant;
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    unit: r.unit,
    reorderLevel: r.reorder_level,
    costPrice: r.cost_price,
    salePrice: r.sale_price,
    active: r.active,
    onHand: { store: r.store, bar: r.bar, restaurant: r.restaurant },
    total,
    purchased: r.purchased,
    issued: r.issued,
    sold: r.sold,
    adjusted: r.adjusted,
    status: total <= 0 ? 'out' : total <= r.reorder_level ? 'low' : 'ok',
    stockValue: Math.max(0, total) * r.cost_price,
  };
}

export const MOVEMENT_SELECT = `SELECT m.*, i.name AS item_name, i.unit AS item_unit, s.name AS created_by_name
  FROM stock_movements m JOIN items i ON i.id = m.item_id LEFT JOIN staff s ON s.id = m.created_by`;

export interface MovementWithNames extends MovementRow {
  item_name: string;
  item_unit: string;
  created_by_name: string | null;
}

export const SALE_SELECT = `SELECT x.*, s.name AS recorded_by_name FROM sales x LEFT JOIN staff s ON s.id = x.recorded_by`;

export interface SaleWithNames extends SaleRow {
  recorded_by_name: string | null;
}

export type StockService = ReturnType<typeof createStockService>;

export function createStockService({ db, config, now }: StockDeps) {
  const today = () => todayIn(config.hotel.timezone, now());

  async function getItem(id: number, q: Db = db): Promise<ItemWithLevels | undefined> {
    return q.one<ItemWithLevels>(`${ITEM_SELECT} WHERE i.id = $1 GROUP BY i.id`, [id]);
  }

  /** Locks a product's row, so stock changes to it happen one at a time (even across servers). */
  async function lockItem(q: Db, id: number): Promise<ItemRow> {
    const item = await q.one<ItemRow>('SELECT * FROM items WHERE id = $1 FOR UPDATE', [id]);
    if (!item) throw new AppError('Product not found.', 404);
    return item;
  }

  async function unitsAt(q: Db, itemId: number, location: StockLocation): Promise<number> {
    const row = await getItem(itemId, q);
    return row ? row[location] : 0;
  }

  function checkDate(date: string | undefined): string {
    const day = date ?? today();
    if (day > today()) throw new AppError('The date cannot be in the future.');
    return day;
  }

  async function insertMovement(
    q: Db,
    m: {
      itemId: number;
      kind: MovementKind;
      from: StockLocation | null;
      to: StockLocation | null;
      quantity: number;
      unitCost?: number | null;
      unitPrice?: number | null;
      supplier?: string;
      note?: string;
      businessDate: string;
      staffId: number | null;
    },
  ): Promise<number> {
    const row = await q.one<{ id: number }>(
      `INSERT INTO stock_movements (item_id, kind, from_location, to_location, quantity, unit_cost, unit_price,
         supplier, note, business_date, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [
        m.itemId,
        m.kind,
        m.from,
        m.to,
        m.quantity,
        m.unitCost ?? null,
        m.unitPrice ?? null,
        m.supplier ?? '',
        m.note ?? '',
        m.businessDate,
        m.staffId,
        now(),
      ],
    );
    return row!.id;
  }

  const getMovement = async (id: number) =>
    (await db.one<MovementWithNames>(`${MOVEMENT_SELECT} WHERE m.id = $1`, [id]))!;

  function notEnough(item: ItemRow, have: number, location: StockLocation): never {
    throw new AppError(`Only ${have} ${item.unit}${have === 1 ? '' : 's'} of ${item.name} in the ${location}.`, 409);
  }

  return {
    async list(): Promise<InventoryResponse> {
      const rows = await db.query<ItemWithLevels>(`${ITEM_SELECT} GROUP BY i.id ORDER BY i.category, i.name`);
      const items = rows.map(toInventoryItem);
      const active = items.filter((i) => i.active);
      const month = `${today().slice(0, 8)}01`;
      const spent = await db.one<{ n: number }>(
        `SELECT COALESCE(SUM(quantity * unit_cost), 0)::bigint AS n FROM stock_movements
         WHERE kind = 'purchase' AND business_date >= $1`,
        [month],
      );
      return {
        summary: {
          totalItems: active.length,
          unitsOnHand: active.reduce((a, i) => a + i.total, 0),
          unitsPurchased: active.reduce((a, i) => a + i.purchased, 0),
          unitsSold: active.reduce((a, i) => a + i.sold, 0),
          outOfStock: active.filter((i) => i.status === 'out').length,
          lowStock: active.filter((i) => i.status === 'low').length,
          stockValue: active.reduce((a, i) => a + i.stockValue, 0),
          purchasesThisMonth: spent?.n ?? 0,
        },
        items,
      };
    },

    getItem,

    async saveItem(id: number | null, f: ItemRequest): Promise<ItemWithLevels> {
      const clash = await db.one('SELECT 1 FROM items WHERE lower(name) = lower($1) AND id <> $2', [f.name, id ?? 0]);
      if (clash) throw new AppError(`There is already a product called ${f.name}.`, 409);
      const params = [f.name, f.category, f.unit, f.reorderLevel, f.costPrice, f.salePrice, f.active];
      let itemId = id;
      if (id === null) {
        const row = await db.one<{ id: number }>(
          `INSERT INTO items (name, category, unit, reorder_level, cost_price, sale_price, active)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          params,
        );
        itemId = row!.id;
      } else {
        const changed = await db.run(
          `UPDATE items SET name = $1, category = $2, unit = $3, reorder_level = $4, cost_price = $5,
             sale_price = $6, active = $7 WHERE id = $8`,
          [...params, id],
        );
        if (!changed) throw new AppError('Product not found.', 404);
      }
      return (await getItem(itemId!))!;
    },

    /**
     * Deletes a product added by mistake. One with any stock history (or sales) is refused:
     * those records stay for auditing, so it can only be switched off.
     */
    async deleteItem(id: number): Promise<void> {
      await db.tx(async (tx) => {
        const item = await lockItem(tx, id);
        const used =
          (await tx.one('SELECT 1 FROM stock_movements WHERE item_id = $1 LIMIT 1', [id])) ??
          (await tx.one('SELECT 1 FROM sales WHERE item_id = $1 LIMIT 1', [id]));
        if (used) {
          throw new AppError(
            `${item.name} has stock history, so it can't be deleted: those records stay for auditing. Switch it off instead to hide it.`,
            409,
          );
        }
        await tx.run('DELETE FROM items WHERE id = $1', [id]);
      });
    },

    async movements(query: { itemId?: number | undefined; kind?: MovementKind | undefined; limit: number }) {
      return db.query<MovementWithNames>(
        `${MOVEMENT_SELECT}
         WHERE ($1::int IS NULL OR m.item_id = $1) AND ($2::text IS NULL OR m.kind = $2)
         ORDER BY m.business_date DESC, m.created_at DESC, m.id DESC LIMIT $3`,
        [query.itemId ?? null, query.kind ?? null, query.limit],
      );
    },

    /** Stock bought into the store. The product's cost price becomes this purchase's unit cost. */
    async purchase(input: PurchaseRequest, staffId: number | null) {
      const businessDate = checkDate(input.businessDate);
      const id = await db.tx(async (tx) => {
        const item = await lockItem(tx, input.itemId);
        if (!item.active) throw new AppError(`${item.name} is switched off. Switch it on to buy more.`, 409);
        await tx.run('UPDATE items SET cost_price = $1 WHERE id = $2', [input.unitCost, item.id]);
        return insertMovement(tx, {
          itemId: item.id,
          kind: 'purchase',
          from: null,
          to: 'store',
          quantity: input.quantity,
          unitCost: input.unitCost,
          supplier: input.supplier,
          note: input.note,
          businessDate,
          staffId,
        });
      });
      return getMovement(id);
    },

    /** Stock sent from the store to the bar or restaurant. */
    async issue(input: IssueRequest, staffId: number | null) {
      const id = await db.tx(async (tx) => {
        const item = await lockItem(tx, input.itemId);
        const have = await unitsAt(tx, item.id, 'store');
        if (have < input.quantity) notEnough(item, have, 'store');
        return insertMovement(tx, {
          itemId: item.id,
          kind: 'issue',
          from: 'store',
          to: input.to,
          quantity: input.quantity,
          note: input.note,
          businessDate: today(),
          staffId,
        });
      });
      return getMovement(id);
    },

    /** A count correction or write-off: negative removes units, positive adds them. */
    async adjust(input: AdjustmentRequest, staffId: number | null) {
      const id = await db.tx(async (tx) => {
        const item = await lockItem(tx, input.itemId);
        const loss = input.quantity < 0;
        const quantity = Math.abs(input.quantity);
        if (loss) {
          const have = await unitsAt(tx, item.id, input.location);
          if (have < quantity) notEnough(item, have, input.location);
        }
        return insertMovement(tx, {
          itemId: item.id,
          kind: 'adjustment',
          from: loss ? input.location : null,
          to: loss ? null : input.location,
          quantity,
          note: input.reason,
          businessDate: today(),
          staffId,
        });
      });
      return getMovement(id);
    },

    /**
     * A bar or restaurant sale. A product from stock comes out of that department's stock; a
     * described sale (a meal) is recorded for the money only.
     */
    async recordSale(input: SaleRequest, staffId: number | null): Promise<SaleWithNames> {
      const businessDate = checkDate(input.businessDate);
      const saleId = await db.tx(async (tx) => {
        let movementId: number | null = null;
        let description = input.description;
        if (input.itemId !== undefined) {
          const item = await lockItem(tx, input.itemId);
          const have = await unitsAt(tx, item.id, input.department);
          if (have < input.quantity) notEnough(item, have, input.department);
          description = item.name;
          movementId = await insertMovement(tx, {
            itemId: item.id,
            kind: 'sale',
            from: input.department,
            to: null,
            quantity: input.quantity,
            unitPrice: input.unitPrice,
            businessDate,
            staffId,
          });
        }
        const row = await tx.one<{ id: number }>(
          `INSERT INTO sales (department, business_date, item_id, description, quantity, unit_price, total,
             movement_id, recorded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [
            input.department,
            businessDate,
            input.itemId ?? null,
            description,
            input.quantity,
            input.unitPrice,
            input.quantity * input.unitPrice,
            movementId,
            staffId,
          ],
        );
        return row!.id;
      });
      return (await db.one<SaleWithNames>(`${SALE_SELECT} WHERE x.id = $1`, [saleId]))!;
    },

    sales(query: { departments: readonly string[]; from?: string | undefined; to?: string | undefined }) {
      return db.query<SaleWithNames>(
        `${SALE_SELECT}
         WHERE x.department = ANY($1::text[]) AND ($2::text IS NULL OR x.business_date >= $2)
           AND ($3::text IS NULL OR x.business_date <= $3)
         ORDER BY x.business_date DESC, x.created_at DESC, x.id DESC LIMIT 1000`,
        [query.departments, query.from ?? null, query.to ?? null],
      );
    },
  };
}
