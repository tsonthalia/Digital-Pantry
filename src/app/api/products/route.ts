import { NextRequest, NextResponse } from "next/server";
import { getSuggestionsForQuery, listProducts } from "@/lib/repository";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") ?? "";
    const suggest = searchParams.get("suggest") === "1";

    if (suggest) {
      const suggestions = await getSuggestionsForQuery(query);
      return NextResponse.json({ suggestions });
    }

    const products = await listProducts(query);
    return NextResponse.json({ products });
  } catch (err) {
    console.error("GET /api/products error:", err);
    return NextResponse.json({ error: "Failed to load products" }, { status: 500 });
  }
}
