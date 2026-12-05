import { NextResponse } from "next/server";
import { seedSamplePantry } from "@/lib/repository";

export async function POST() {
  try {
    const items = await seedSamplePantry();
    return NextResponse.json({ items, count: items.length }, { status: 201 });
  } catch (err) {
    console.error("POST /api/seed error:", err);
    return NextResponse.json({ error: "Failed to seed sample pantry" }, { status: 500 });
  }
}
