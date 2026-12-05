import { NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";

export async function POST() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const items = await ctx.repo.seedSamplePantry();
    return NextResponse.json({ items, count: items.length }, { status: 201 });
  } catch (err) {
    console.error("POST /api/seed error:", err);
    return NextResponse.json({ error: "Failed to seed sample pantry" }, { status: 500 });
  }
}
