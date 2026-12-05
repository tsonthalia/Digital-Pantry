import { NextRequest, NextResponse } from "next/server";
import {
  deleteInventoryItem,
  getInventoryItem,
  markItemOpened,
  moveItemLocation,
  updateInventoryItem,
} from "@/lib/repository";
import type { StorageLocation } from "@/lib/types";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const item = await getInventoryItem(id);
  if (!item) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }
  return NextResponse.json({ item });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    if (body?.action === "open") {
      const result = await markItemOpened(id, {
        openedAt: body.openedAt,
        keepInCurrentLocation: Boolean(body.keepInCurrentLocation),
      });
      if (!result) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }
      return NextResponse.json(result);
    }

    if (body?.action === "move") {
      const toLocation = body.toLocation as StorageLocation;
      if (!["pantry", "fridge", "freezer"].includes(toLocation)) {
        return NextResponse.json({ error: "Invalid storage location" }, { status: 400 });
      }
      const item = await moveItemLocation(id, toLocation);
      if (!item) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }
      return NextResponse.json({ item });
    }

    const updated = await updateInventoryItem(id, body);
    if (!updated) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }
    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/inventory/[id] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update item" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const deleted = await deleteInventoryItem(id);
  if (!deleted) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
