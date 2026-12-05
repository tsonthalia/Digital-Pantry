import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServiceRoleKey, getSupabaseUrl } from "./config.ts";

let cachedAdmin: SupabaseClient | null = null;
let cachedAdminKey = "";

export function createSupabaseAdminClient(): SupabaseClient {
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  }

  const key = `${url}::${serviceKey.slice(0, 12)}`;
  if (!cachedAdmin || cachedAdminKey !== key) {
    cachedAdmin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedAdminKey = key;
  }
  return cachedAdmin;
}
