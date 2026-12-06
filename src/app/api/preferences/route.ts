import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import type { UpdateCookingPreferencesInput } from "@/lib/types";

export async function GET() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const preferences = await ctx.repo.getCookingPreferences();
    return NextResponse.json({ preferences });
  } catch (err) {
    console.error("GET /api/preferences error:", err);
    return NextResponse.json({ error: "Failed to load preferences" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as UpdateCookingPreferencesInput;
    const preferences = await ctx.repo.updateCookingPreferences(body);
    return NextResponse.json({ preferences });
  } catch (err) {
    console.error("PATCH /api/preferences error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save preferences" },
      { status: 400 }
    );
  }
}
