import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";

export async function GET(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") ?? "";
    const suggest = searchParams.get("suggest") === "1";

    if (suggest) {
      const suggestions = await ctx.repo.getSuggestionsForQuery(query);
      return NextResponse.json({ suggestions });
    }

    const products = await ctx.repo.listProducts(query);
    return NextResponse.json({ products });
  } catch (err) {
    console.error("GET /api/products error:", err);
    return NextResponse.json({ error: "Failed to load products" }, { status: 500 });
  }
}
