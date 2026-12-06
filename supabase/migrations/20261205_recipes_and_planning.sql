-- Digital Pantry — Migration: Recipe Book, Cooking Preferences, Weekly Plan & Grocery List State
-- Safe to run on an existing Supabase project that already has pantries, products, inventory_items, receipt_scans.

CREATE TABLE IF NOT EXISTS public.recipes (
  id TEXT PRIMARY KEY,
  pantry_id UUID NOT NULL REFERENCES public.pantries(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  servings INTEGER NOT NULL DEFAULT 2 CHECK (servings > 0),
  prep_minutes INTEGER,
  cook_minutes INTEGER,
  ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_type TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'text_import', 'url_import', 'ai_generated')),
  source_url TEXT,
  source_name TEXT,
  is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recipes_pantry ON public.recipes(pantry_id);
CREATE INDEX IF NOT EXISTS idx_recipes_pantry_updated ON public.recipes(pantry_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.cooking_preferences (
  pantry_id UUID PRIMARY KEY REFERENCES public.pantries(id) ON DELETE CASCADE,
  preferred_stores JSONB NOT NULL DEFAULT '[]'::jsonb,
  cook_sessions_per_week INTEGER NOT NULL DEFAULT 2 CHECK (cook_sessions_per_week > 0),
  meals_per_session INTEGER NOT NULL DEFAULT 2 CHECK (meals_per_session > 0),
  default_recipes_per_week INTEGER NOT NULL DEFAULT 2 CHECK (default_recipes_per_week > 0),
  default_servings_per_recipe INTEGER NOT NULL DEFAULT 2 CHECK (default_servings_per_recipe > 0),
  dietary_preferences JSONB NOT NULL DEFAULT '[]'::jsonb,
  disliked_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
  cuisine_preferences JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_cook_minutes INTEGER,
  prioritize_pantry BOOLEAN NOT NULL DEFAULT TRUE,
  custom_notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.weekly_plan_items (
  id TEXT PRIMARY KEY,
  pantry_id UUID NOT NULL REFERENCES public.pantries(id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  servings INTEGER NOT NULL DEFAULT 2 CHECK (servings > 0),
  label TEXT,
  cooked BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_weekly_plan_items_pantry ON public.weekly_plan_items(pantry_id, position);
CREATE INDEX IF NOT EXISTS idx_weekly_plan_items_recipe ON public.weekly_plan_items(recipe_id);

CREATE TABLE IF NOT EXISTS public.grocery_list_state (
  pantry_id UUID PRIMARY KEY REFERENCES public.pantries(id) ON DELETE CASCADE,
  checked_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  already_have_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  manual_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cooking_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_plan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grocery_list_state ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.recipes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cooking_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.weekly_plan_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.grocery_list_state TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.recipes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cooking_preferences TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.weekly_plan_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.grocery_list_state TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recipes' AND policyname = 'recipes_select_member') THEN
    CREATE POLICY "recipes_select_member" ON public.recipes FOR SELECT TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recipes' AND policyname = 'recipes_insert_member') THEN
    CREATE POLICY "recipes_insert_member" ON public.recipes FOR INSERT TO authenticated
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recipes' AND policyname = 'recipes_update_member') THEN
    CREATE POLICY "recipes_update_member" ON public.recipes FOR UPDATE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())))
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recipes' AND policyname = 'recipes_delete_member') THEN
    CREATE POLICY "recipes_delete_member" ON public.recipes FOR DELETE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cooking_preferences' AND policyname = 'cooking_preferences_select_member') THEN
    CREATE POLICY "cooking_preferences_select_member" ON public.cooking_preferences FOR SELECT TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cooking_preferences' AND policyname = 'cooking_preferences_insert_member') THEN
    CREATE POLICY "cooking_preferences_insert_member" ON public.cooking_preferences FOR INSERT TO authenticated
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cooking_preferences' AND policyname = 'cooking_preferences_update_member') THEN
    CREATE POLICY "cooking_preferences_update_member" ON public.cooking_preferences FOR UPDATE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())))
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cooking_preferences' AND policyname = 'cooking_preferences_delete_member') THEN
    CREATE POLICY "cooking_preferences_delete_member" ON public.cooking_preferences FOR DELETE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'weekly_plan_items' AND policyname = 'weekly_plan_items_select_member') THEN
    CREATE POLICY "weekly_plan_items_select_member" ON public.weekly_plan_items FOR SELECT TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'weekly_plan_items' AND policyname = 'weekly_plan_items_insert_member') THEN
    CREATE POLICY "weekly_plan_items_insert_member" ON public.weekly_plan_items FOR INSERT TO authenticated
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'weekly_plan_items' AND policyname = 'weekly_plan_items_update_member') THEN
    CREATE POLICY "weekly_plan_items_update_member" ON public.weekly_plan_items FOR UPDATE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())))
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'weekly_plan_items' AND policyname = 'weekly_plan_items_delete_member') THEN
    CREATE POLICY "weekly_plan_items_delete_member" ON public.weekly_plan_items FOR DELETE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'grocery_list_state' AND policyname = 'grocery_list_state_select_member') THEN
    CREATE POLICY "grocery_list_state_select_member" ON public.grocery_list_state FOR SELECT TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'grocery_list_state' AND policyname = 'grocery_list_state_insert_member') THEN
    CREATE POLICY "grocery_list_state_insert_member" ON public.grocery_list_state FOR INSERT TO authenticated
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'grocery_list_state' AND policyname = 'grocery_list_state_update_member') THEN
    CREATE POLICY "grocery_list_state_update_member" ON public.grocery_list_state FOR UPDATE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())))
      WITH CHECK (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'grocery_list_state' AND policyname = 'grocery_list_state_delete_member') THEN
    CREATE POLICY "grocery_list_state_delete_member" ON public.grocery_list_state FOR DELETE TO authenticated
      USING (pantry_id IN (SELECT pm.pantry_id FROM public.pantry_members pm WHERE pm.user_id = (select auth.uid())));
  END IF;
END $$;
