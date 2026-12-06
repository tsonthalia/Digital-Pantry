import { NextRequest, NextResponse } from "next/server";
import { computeWeeklyGroceryList } from "@/lib/grocery-list";
import { resolvePantryContext } from "@/lib/pantry-context";
import type { UpdateGroceryListStateInput } from "@/lib/types";

export async function GET() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [planItems, inventory, groceryState] = await Promise.all([
      ctx.repo.listWeeklyPlan(),
      ctx.repo.listInventory(),
      ctx.repo.getGroceryListState(),
    ]);

    const groceryList = computeWeeklyGroceryList({
      planItems,
      inventory,
      groceryState,
    });

    return NextResponse.json({ groceryState, groceryList });
  } catch (err) {
    console.error("GET /api/grocery-list error:", err);
    return NextResponse.json({ error: "Failed to compute grocery list" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as UpdateGroceryListStateInput;
    const groceryState = await ctx.repo.updateGroceryListState(body);
    return NextResponse.json({ groceryState });
  } catch (err) {
    console.error("PATCH /api/grocery-list error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update grocery list" },
      { status: 400 }
    );
  }
}
