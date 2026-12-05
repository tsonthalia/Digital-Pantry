import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "pantry.db");

declare global {
  // eslint-disable-next-line no-var
  var __pantryDb: DatabaseSync | undefined;
  // eslint-disable-next-line no-var
  var __pantryDbPath: string | undefined;
}

function initializeSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'other',
      default_location TEXT NOT NULL DEFAULT 'pantry',
      default_unit TEXT NOT NULL DEFAULT 'item',
      pantry_days INTEGER,
      fridge_days INTEGER,
      freezer_days INTEGER,
      opened_pantry_days INTEGER,
      opened_fridge_days INTEGER,
      refrigerate_after_opening INTEGER NOT NULL DEFAULT 0,
      aliases TEXT NOT NULL DEFAULT '[]',
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'item',
      location TEXT NOT NULL,
      is_opened INTEGER NOT NULL DEFAULT 0,
      opened_at TEXT,
      added_at TEXT NOT NULL,
      printed_expiration_date TEXT,
      effective_expiration_date TEXT,
      expiration_source TEXT NOT NULL DEFAULT 'inferred',
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_inventory_location ON inventory_items(location);
    CREATE INDEX IF NOT EXISTS idx_inventory_expiration ON inventory_items(effective_expiration_date);
    CREATE INDEX IF NOT EXISTS idx_inventory_product ON inventory_items(product_id);

    -- Prepared for Phase 2 receipt capture history
    CREATE TABLE IF NOT EXISTS receipt_scans (
      id TEXT PRIMARY KEY,
      store_name TEXT,
      purchased_at TEXT,
      raw_extraction_json TEXT,
      item_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}

export function getDb(customPath?: string): DatabaseSync {
  const targetPath = customPath ?? process.env.PANTRY_DB_PATH ?? DEFAULT_DB_PATH;

  if (global.__pantryDb && global.__pantryDbPath === targetPath) {
    return global.__pantryDb;
  }

  if (global.__pantryDb) {
    try {
      global.__pantryDb.close();
    } catch {
      // ignore close errors during hot-reload or test switch
    }
  }

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  initializeSchema(db);

  global.__pantryDb = db;
  global.__pantryDbPath = targetPath;
  return db;
}

export function resetDbForTests() {
  if (global.__pantryDb) {
    try {
      global.__pantryDb.close();
    } catch {
      // ignore
    }
  }
  global.__pantryDb = undefined;
  global.__pantryDbPath = undefined;
}
