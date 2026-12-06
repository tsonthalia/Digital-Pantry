import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import type { AddInventoryInput, InventoryItemWithProduct } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { items?: AddInventoryInput[] };
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const validItems = rawItems.filter((item) => item?.name && item.name.trim());

    if (validItems.length === 0) {
      return NextResponse.json({ error: "At least one item is required" }, { status: 400 });
    }

    const created: InventoryItemWithProduct[] = [];
    for (const item of validItems) {
      created.push(await ctx.repo.addInventoryItem(item));
    }

    return NextResponse.json({ items: created, addedCount: created.length }, { status: 201 });
  } catch (err) {
    console.error("POST /api/inventory/batch error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add items" },
      { status: 400 }
    );
  }
}
