import { NextResponse } from "next/server";
import { exportAllData } from "@/lib/repository";

export async function GET() {
  try {
    const payload = await exportAllData();
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": 'attachment; filename="digital-pantry-export.json"',
      },
    });
  } catch (err) {
    console.error("GET /api/export error:", err);
    return NextResponse.json({ error: "Failed to export data" }, { status: 500 });
  }
}
