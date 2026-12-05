import { createPantryRepository, type PantryRepository } from "./repository.ts";
import { sqliteStore } from "./storage/sqlite-store.ts";
import { createSupabasePantryStore } from "./storage/supabase-store.ts";
import { createSupabaseAdminClient } from "./supabase/admin.ts";
import { isSupabaseAuthConfigured } from "./supabase/config.ts";
import { createSupabaseServerClient } from "./supabase/server.ts";

export interface PantryContext {
  mode: "supabase" | "sqlite";
  pantryId: string;
  pantryName: string;
  userEmail: string | null;
  repo: PantryRepository;
}

/**
 * Resolves the active pantry repository for the current server request.
 * - In Supabase Auth mode: verifies the logged-in user and binds to their pantry_id (enforced by RLS).
 * - In local SQLite mode: returns the local SQLite pantry repository.
 * Returns null if Supabase Auth is active and no user is signed in.
 */
export async function resolvePantryContext(): Promise<PantryContext | null> {
  if (!isSupabaseAuthConfigured()) {
    return {
      mode: "sqlite",
      pantryId: "local",
      pantryName: "My Pantry",
      userEmail: null,
      repo: createPantryRepository(sqliteStore),
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  // Find the user's pantry membership
  const { data: memberships, error: memError } = await supabase
    .from("pantry_members")
    .select("pantry_id, pantries(name)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1);

  if (memError) {
    throw new Error(`Failed to load pantry membership: ${memError.message}`);
  }

  let pantryId: string | null = memberships?.[0]?.pantry_id ?? null;
  let pantryName = "My Pantry";

  const joined = memberships?.[0]?.pantries as
    | { name?: string }
    | Array<{ name?: string }>
    | null
    | undefined;
  if (Array.isArray(joined)) {
    pantryName = joined[0]?.name || "My Pantry";
  } else if (joined && typeof joined === "object") {
    pantryName = joined.name || "My Pantry";
  }

  // Defensive self-healing: if a user was created in Supabase Dashboard directly
  // without going through /api/auth/signup, provision their private pantry once.
  if (!pantryId) {
    const admin = createSupabaseAdminClient();
    const { data: createdPantry, error: createErr } = await admin
      .from("pantries")
      .insert({ name: "My Pantry" })
      .select("id, name")
      .single();

    if (createErr || !createdPantry) {
      throw new Error(`Failed to provision pantry: ${createErr?.message ?? "unknown error"}`);
    }

    const { error: linkErr } = await admin.from("pantry_members").insert({
      pantry_id: createdPantry.id,
      user_id: user.id,
      role: "owner",
    });

    if (linkErr) {
      throw new Error(`Failed to link pantry member: ${linkErr.message}`);
    }

    pantryId = createdPantry.id;
    pantryName = createdPantry.name || "My Pantry";
  }

  const store = createSupabasePantryStore(supabase, pantryId!);
  return {
    mode: "supabase",
    pantryId: pantryId!,
    pantryName,
    userEmail: user.email ?? null,
    repo: createPantryRepository(store),
  };
}
