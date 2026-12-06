import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import { importRecipeFromText, importRecipeFromUrl } from "@/lib/recipe-importer";

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      mode?: "url" | "text";
      url?: string;
      text?: string;
    };

    if (body.mode === "url") {
      if (!body.url?.trim()) {
        return NextResponse.json({ error: "Please paste a recipe URL." }, { status: 400 });
      }
      const result = await importRecipeFromUrl(body.url);
      return NextResponse.json(result);
    }

    if (body.mode === "text") {
      if (!body.text?.trim()) {
        return NextResponse.json({ error: "Please paste recipe text." }, { status: 400 });
      }
      const result = await importRecipeFromText(body.text);
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { error: "Specify mode: 'url' or 'text'." },
      { status: 400 }
    );
  } catch (err) {
    console.error("POST /api/recipes/import error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import recipe" },
      { status: 400 }
    );
  }
}
