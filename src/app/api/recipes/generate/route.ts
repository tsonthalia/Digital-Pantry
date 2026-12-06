import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import { generatePersonalizedRecipes } from "@/lib/recipes-ai";
import type { RecipeGenerationRequest } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as RecipeGenerationRequest;

    const [preferences, inventory, existingRecipes] = await Promise.all([
      ctx.repo.getCookingPreferences(),
      ctx.repo.listInventory(),
      ctx.repo.listRecipes(),
    ]);

    const result = await generatePersonalizedRecipes({
      request: body,
      preferences,
      inventory,
      existingRecipes,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/recipes/generate error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate recipes" },
      { status: 500 }
    );
  }
}
