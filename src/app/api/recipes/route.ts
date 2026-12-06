import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import type { CreateRecipeInput } from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") ?? "";
    const category = searchParams.get("category") ?? "all";
    const favoriteOnly = searchParams.get("favorite") === "true";

    const recipes = await ctx.repo.listRecipes({ query, category, favoriteOnly });
    return NextResponse.json({ recipes });
  } catch (err) {
    console.error("GET /api/recipes error:", err);
    return NextResponse.json({ error: "Failed to load recipes" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as CreateRecipeInput;
    if (!body?.title || !body.title.trim()) {
      return NextResponse.json({ error: "Recipe title is required" }, { status: 400 });
    }

    const recipe = await ctx.repo.createRecipe(body);
    return NextResponse.json({ recipe }, { status: 201 });
  } catch (err) {
    console.error("POST /api/recipes error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save recipe" },
      { status: 400 }
    );
  }
}
