import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = (await request.json()) as Partial<{
      servings: number;
      label: string | null;
      cooked: boolean;
      position: number;
    }>;

    const updated = await ctx.repo.updateWeeklyPlanItem(id, body);
    if (!updated) {
      return NextResponse.json({ error: "Weekly plan item not found" }, { status: 404 });
    }
    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/weekly-plan/[id] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update weekly plan item" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const deleted = await ctx.repo.removeWeeklyPlanItem(id);
    if (!deleted) {
      return NextResponse.json({ error: "Weekly plan item not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/weekly-plan/[id] error:", err);
    return NextResponse.json({ error: "Failed to remove item" }, { status: 500 });
  }
}
