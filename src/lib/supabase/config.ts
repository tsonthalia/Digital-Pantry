export function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^["']|["']$/g, "");
  if (!cleaned) return "";

  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withScheme);

    // Handle accidental paste of Supabase dashboard URL:
    // https://supabase.com/dashboard/project/<ref>/... -> https://<ref>.supabase.co
    const dashboardMatch = parsed.pathname.match(/^\/dashboard\/project\/([a-z0-9_-]+)/i);
    if (
      (parsed.hostname === "supabase.com" || parsed.hostname === "app.supabase.com") &&
      dashboardMatch
    ) {
      return `https://${dashboardMatch[1]}.supabase.co`;
    }

    // Strip any extra path such as /rest/v1 or trailing slashes
    return parsed.origin;
  } catch {
    return cleaned.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  }
}

export function getSupabaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim() || "";
  return normalizeSupabaseUrl(raw);
}

export function getSupabasePublishableKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    ""
  ).replace(/^["']|["']$/g, "");
}

export function getSupabaseServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "").replace(/^["']|["']$/g, "");
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabasePublishableKey());
}
