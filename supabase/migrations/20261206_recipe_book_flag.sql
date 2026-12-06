-- Digital Pantry — Migration: Track whether a recipe is saved in the Recipe Book vs weekly-plan-only
-- Safe, additive, idempotent migration for existing Supabase projects.

ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS in_recipe_book BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_recipes_pantry_book_updated
  ON public.recipes(pantry_id, in_recipe_book, updated_at DESC);
