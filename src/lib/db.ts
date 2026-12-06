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

    -- Recipe Book
    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      categories TEXT NOT NULL DEFAULT '[]',
      servings INTEGER NOT NULL DEFAULT 2,
      prep_minutes INTEGER,
      cook_minutes INTEGER,
      ingredients TEXT NOT NULL DEFAULT '[]',
      instructions TEXT NOT NULL DEFAULT '[]',
      source_type TEXT NOT NULL DEFAULT 'manual',
      source_url TEXT,
      source_name TEXT,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      in_recipe_book INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_recipes_favorite ON recipes(is_favorite);
    CREATE INDEX IF NOT EXISTS idx_recipes_updated ON recipes(updated_at);

    -- Personalization & Cooking Preferences (single row per local pantry)
    CREATE TABLE IF NOT EXISTS cooking_preferences (
      id TEXT PRIMARY KEY,
      preferred_stores TEXT NOT NULL DEFAULT '[]',
      cook_sessions_per_week INTEGER NOT NULL DEFAULT 2,
      meals_per_session INTEGER NOT NULL DEFAULT 2,
      default_recipes_per_week INTEGER NOT NULL DEFAULT 2,
      default_servings_per_recipe INTEGER NOT NULL DEFAULT 2,
      dietary_preferences TEXT NOT NULL DEFAULT '[]',
      disliked_ingredients TEXT NOT NULL DEFAULT '[]',
      cuisine_preferences TEXT NOT NULL DEFAULT '[]',
      max_cook_minutes INTEGER,
      prioritize_pantry INTEGER NOT NULL DEFAULT 1,
      custom_notes TEXT,
      updated_at TEXT NOT NULL
    );

    -- Active Weekly Meal Plan
    CREATE TABLE IF NOT EXISTS weekly_plan_items (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL,
      servings INTEGER NOT NULL DEFAULT 2,
      label TEXT,
      cooked INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_weekly_plan_recipe ON weekly_plan_items(recipe_id);
    CREATE INDEX IF NOT EXISTS idx_weekly_plan_position ON weekly_plan_items(position);

    -- Weekly Grocery List Check-off & Override State (single row per local pantry)
    CREATE TABLE IF NOT EXISTS grocery_list_state (
      id TEXT PRIMARY KEY,
      checked_keys TEXT NOT NULL DEFAULT '[]',
      already_have_keys TEXT NOT NULL DEFAULT '[]',
      manual_items TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );
  `);

  // Safe migration for existing local SQLite databases created before in_recipe_book existed
  const recipeColumns = db.prepare("PRAGMA table_info(recipes)").all() as Array<{ name?: string }>;
  if (!recipeColumns.some((col) => col.name === "in_recipe_book")) {
    db.exec("ALTER TABLE recipes ADD COLUMN in_recipe_book INTEGER NOT NULL DEFAULT 1;");
  }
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
