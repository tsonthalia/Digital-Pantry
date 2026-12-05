import { NextRequest, NextResponse } from "next/server";
import { resolvePantryContext } from "@/lib/pantry-context";
import {
  getDemoReceiptResult,
  getGeminiModel,
  isGeminiConfigured,
  parseReceiptWithGemini,
} from "@/lib/receipt-parser";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

export async function GET() {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const recentScans = await ctx.repo.listReceiptScans(10);
    return NextResponse.json({
      geminiConfigured: isGeminiConfigured(),
      model: getGeminiModel(),
      recentScans,
    });
  } catch (err) {
    console.error("GET /api/receipts/scan error:", err);
    return NextResponse.json({ error: "Failed to load receipt status" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolvePantryContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") ?? "";
    const catalog = await ctx.repo.listProducts();

    if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => ({}))) as { demo?: boolean };
      if (body.demo) {
        const result = getDemoReceiptResult(catalog);
        return NextResponse.json({
          result,
          geminiConfigured: isGeminiConfigured(),
        });
      }
      return NextResponse.json({ error: "Expected multipart image upload" }, { status: 400 });
    }

    const formData = await request.formData();
    const demoFlag = formData.get("demo");
    if (demoFlag === "true" || demoFlag === "1") {
      const result = getDemoReceiptResult(catalog);
      return NextResponse.json({
        result,
        geminiConfigured: isGeminiConfigured(),
      });
    }

    const file = formData.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please attach a receipt photo." }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "Uploaded image is empty." }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image is too large (max 15 MB)." },
        { status: 413 }
      );
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not set yet. Add it to .env.local and restart the dev server (or click Try Sample to test the review flow).",
          geminiConfigured: false,
        },
        { status: 503 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const imageBase64 = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = file.type && file.type.startsWith("image/") ? file.type : "image/jpeg";

    const result = await parseReceiptWithGemini({
      imageBase64,
      mimeType,
      catalog,
    });

    return NextResponse.json({
      result,
      geminiConfigured: true,
    });
  } catch (err) {
    console.error("POST /api/receipts/scan error:", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to scan receipt",
        geminiConfigured: isGeminiConfigured(),
      },
      { status: 500 }
    );
  }
}
