import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import type { AddInventoryInput, InventoryFilter } from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const locationParam = searchParams.get("location") ?? "all";
    const query = searchParams.get("q") ?? "";

    const validLocations = new Set(["all", "fridge", "freezer", "pantry", "spices", "expiring"]);
    const location = validLocations.has(locationParam)
      ? (locationParam as InventoryFilter)
      : "all";

    const allItems = await ctx.repo.listInventory();
    const counts = {
      all: allItems.length,
      fridge: allItems.filter((i) => i.location === "fridge").length,
      freezer: allItems.filter((i) => i.location === "freezer").length,
      pantry: allItems.filter((i) => i.location === "pantry" && i.product.category !== "spices")
        .length,
      spices: allItems.filter((i) => i.product.category === "spices").length,
      expiring: allItems.filter(
        (i) =>
          i.freshnessStatus === "expired" ||
          i.freshnessStatus === "urgent" ||
          i.freshnessStatus === "soon"
      ).length,
    };

    const items =
      location === "all" && !query.trim()
        ? allItems
        : await ctx.repo.listInventory({ location, query });
    return NextResponse.json({ items, counts });
  } catch (err) {
    console.error("GET /api/inventory error:", err);
    return NextResponse.json({ error: "Failed to load inventory" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as AddInventoryInput;
    if (!body?.name || !body.name.trim()) {
      return NextResponse.json({ error: "Item name is required" }, { status: 400 });
    }
    const item = await ctx.repo.addInventoryItem(body);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("POST /api/inventory error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add item" },
      { status: 400 }
    );
  }
}
