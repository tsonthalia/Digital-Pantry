-- Digital Pantry — Supabase Postgres Schema
-- Run this once in the Supabase Dashboard -> SQL Editor -> New Query.

CREATE TABLE IF NOT EXISTS public.products (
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
  refrigerate_after_opening BOOLEAN NOT NULL DEFAULT FALSE,
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'item',
  location TEXT NOT NULL,
  is_opened BOOLEAN NOT NULL DEFAULT FALSE,
  opened_at TEXT,
  added_at TEXT NOT NULL,
  printed_expiration_date TEXT,
  effective_expiration_date TEXT,
  expiration_source TEXT NOT NULL DEFAULT 'inferred',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_location ON public.inventory_items(location);
CREATE INDEX IF NOT EXISTS idx_inventory_expiration ON public.inventory_items(effective_expiration_date);
CREATE INDEX IF NOT EXISTS idx_inventory_product ON public.inventory_items(product_id);

CREATE TABLE IF NOT EXISTS public.receipt_scans (
  id TEXT PRIMARY KEY,
  store_name TEXT,
  purchased_at TEXT,
  raw_extraction_json JSONB,
  item_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security with no public policies so only your server-side
-- Next.js app (using SUPABASE_SERVICE_ROLE_KEY) can read or write pantry data.
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_scans ENABLE ROW LEVEL SECURITY;

-- Explicitly grant DML privileges to service_role (needed on Supabase Postgres 17+)
-- while keeping anon and authenticated blocked.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.receipt_scans TO service_role;
