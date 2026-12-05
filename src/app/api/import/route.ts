import { NextRequest, NextResponse } from "next/server";
import { importExportedData } from "@/lib/repository";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON backup file." }, { status: 400 });
    }

    const result = await importExportedData(body);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error("POST /api/import error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import backup" },
      { status: 400 }
    );
  }
}
