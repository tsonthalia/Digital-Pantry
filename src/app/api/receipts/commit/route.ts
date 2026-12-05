import { NextRequest, NextResponse } from "next/server";
import { addReceiptItemsBatch } from "@/lib/repository";
import type { CommitReceiptItemInput } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      storeName?: string | null;
      purchasedAt?: string | null;
      items?: CommitReceiptItemInput[];
    };

    if (!Array.isArray(body?.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one item to add." },
        { status: 400 }
      );
    }

    const result = await addReceiptItemsBatch({
      storeName: body.storeName,
      purchasedAt: body.purchasedAt,
      items: body.items,
    });

    return NextResponse.json(
      {
        items: result.items,
        scan: result.scan,
        addedCount: result.items.length,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/receipts/commit error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save receipt items" },
      { status: 400 }
    );
  }
}
