import { NextRequest, NextResponse } from "next/server";
import { inferShelfLifeWithGemini, isGeminiConfigured } from "@/lib/receipt-parser";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { name?: string };
    const name = body?.name?.trim();
    if (!name) {
      return NextResponse.json({ error: "Item name is required" }, { status: 400 });
    }
    const suggestion = await inferShelfLifeWithGemini(name);
    return NextResponse.json({
      suggestion,
      geminiConfigured: isGeminiConfigured(),
    });
  } catch (err) {
    console.error("POST /api/shelf-life/infer error:", err);
    return NextResponse.json({ error: "Failed to infer shelf life" }, { status: 500 });
  }
}
