import { PantryApp } from "@/components/PantryApp";
import { isAuthEnabled } from "@/lib/auth";
import { isGeminiConfigured } from "@/lib/receipt-parser";
import {
  getStorageMode,
  listInventory,
  listProducts,
  listReceiptScans,
} from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [initialItems, initialProducts, initialScans] = await Promise.all([
    listInventory(),
    listProducts(),
    listReceiptScans(10),
  ]);

  return (
    <PantryApp
      initialItems={initialItems}
      initialProducts={initialProducts}
      initialScans={initialScans}
      initialGeminiConfigured={isGeminiConfigured()}
      storageMode={getStorageMode()}
      authEnabled={isAuthEnabled()}
    />
  );
}
