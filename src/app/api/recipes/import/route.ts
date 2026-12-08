import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import { importRecipeFromPhoto, importRecipeFromText, importRecipeFromUrl } from "@/lib/recipe-importer";

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const image = (await request.formData()).get("image");
      if (!(image instanceof File) || !image.size || !["image/jpeg", "image/png", "image/webp"].includes(image.type)) {
        return NextResponse.json({ error: "Choose a JPEG, PNG or WebP image." }, { status: 400 });
      }
      if (image.size > 10 * 1024 * 1024) {
        return NextResponse.json({ error: "Choose an image smaller than 10 MB." }, { status: 413 });
      }
      const result = await importRecipeFromPhoto({
        mimeType: image.type,
        data: Buffer.from(await image.arrayBuffer()).toString("base64"),
      });
      return NextResponse.json(result);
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
