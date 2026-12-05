-- Digital Pantry — Multi-User / Multi-Pantry Supabase Postgres Schema
-- Supports private personal pantries today and shared household pantries via pantry_members.

CREATE TABLE IF NOT EXISTS public.pantries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'My Pantry',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pantry_members (
  pantry_id UUID NOT NULL REFERENCES public.pantries(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (pantry_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_pantry_members_user ON public.pantry_members(user_id, pantry_id);

CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  pantry_id UUID NOT NULL REFERENCES public.pantries(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT products_pantry_normalized_name_unique UNIQUE (pantry_id, normalized_name)
);

CREATE INDEX IF NOT EXISTS idx_products_pantry ON public.products(pantry_id);

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id TEXT PRIMARY KEY,
  pantry_id UUID NOT NULL REFERENCES public.pantries(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_inventory_pantry ON public.inventory_items(pantry_id);
CREATE INDEX IF NOT EXISTS idx_inventory_location ON public.inventory_items(location);
CREATE INDEX IF NOT EXISTS idx_inventory_expiration ON public.inventory_items(effective_expiration_date);
CREATE INDEX IF NOT EXISTS idx_inventory_product ON public.inventory_items(product_id);

CREATE TABLE IF NOT EXISTS public.receipt_scans (
  id TEXT PRIMARY KEY,
  pantry_id UUID NOT NULL REFERENCES public.pantries(id) ON DELETE CASCADE,
  store_name TEXT,
  purchased_at TEXT,
  raw_extraction_json JSONB,
  item_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_receipt_scans_pantry ON public.receipt_scans(pantry_id);

-- Row Level Security
ALTER TABLE public.pantries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pantry_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_scans ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, UPDATE ON TABLE public.pantries TO authenticated;
GRANT SELECT ON TABLE public.pantry_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.receipt_scans TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pantries TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pantry_members TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.receipt_scans TO service_role;

-- RLS Policies
CREATE POLICY "pantry_members_select_own"
  ON public.pantry_members FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "pantries_select_member"
  ON public.pantries FOR SELECT
  TO authenticated
  USING (
    id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "pantries_update_member"
  ON public.pantries FOR UPDATE
  TO authenticated
  USING (
    id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "products_select_member"
  ON public.products FOR SELECT
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "products_insert_member"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "products_update_member"
  ON public.products FOR UPDATE
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "products_delete_member"
  ON public.products FOR DELETE
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "inventory_items_select_member"
  ON public.inventory_items FOR SELECT
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "inventory_items_insert_member"
  ON public.inventory_items FOR INSERT
  TO authenticated
  WITH CHECK (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "inventory_items_update_member"
  ON public.inventory_items FOR UPDATE
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "inventory_items_delete_member"
  ON public.inventory_items FOR DELETE
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "receipt_scans_select_member"
  ON public.receipt_scans FOR SELECT
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "receipt_scans_insert_member"
  ON public.receipt_scans FOR INSERT
  TO authenticated
  WITH CHECK (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "receipt_scans_update_member"
  ON public.receipt_scans FOR UPDATE
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );

CREATE POLICY "receipt_scans_delete_member"
  ON public.receipt_scans FOR DELETE
  TO authenticated
  USING (
    pantry_id IN (
      SELECT pm.pantry_id FROM public.pantry_members pm
      WHERE pm.user_id = (select auth.uid())
    )
  );
