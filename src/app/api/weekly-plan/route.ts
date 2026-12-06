import { NextRequest, NextResponse } from "next/server";
import { computeWeeklyGroceryList } from "@/lib/grocery-list";
import { resolvePantryContext } from "@/lib/pantry-context";

export async function GET() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [items, inventory, groceryState] = await Promise.all([
      ctx.repo.listWeeklyPlan(),
      ctx.repo.listInventory(),
      ctx.repo.getGroceryListState(),
    ]);

    const groceryList = computeWeeklyGroceryList({
      planItems: items,
      inventory,
      groceryState,
    });

    return NextResponse.json({ items, groceryState, groceryList });
  } catch (err) {
    console.error("GET /api/weekly-plan error:", err);
    return NextResponse.json({ error: "Failed to load weekly plan" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      recipeId?: string;
      servings?: number;
      label?: string | null;
      entries?: Array<{ recipeId: string; servings?: number; label?: string | null }>;
    };

    if (Array.isArray(body.entries) && body.entries.length > 0) {
      const created = [];
      for (const entry of body.entries) {
        if (!entry?.recipeId) continue;
        created.push(
          await ctx.repo.addRecipeToWeeklyPlan({
            recipeId: entry.recipeId,
            servings: entry.servings,
            label: entry.label,
          })
        );
      }
      return NextResponse.json({ items: created }, { status: 201 });
    }

    if (!body.recipeId) {
      return NextResponse.json({ error: "recipeId is required" }, { status: 400 });
    }

    const item = await ctx.repo.addRecipeToWeeklyPlan({
      recipeId: body.recipeId,
      servings: body.servings,
      label: body.label,
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("POST /api/weekly-plan error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add to weekly plan" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ctx.repo.clearWeeklyPlan();
    return NextResponse.json({ cleared: true });
  } catch (err) {
    console.error("DELETE /api/weekly-plan error:", err);
    return NextResponse.json({ error: "Failed to clear weekly plan" }, { status: 500 });
  }
}
