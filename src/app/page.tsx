import { redirect } from "next/navigation";
import { PantryApp } from "@/components/PantryApp";
import { isAuthEnabled } from "@/lib/auth";
import { resolvePantryContext } from "@/lib/pantry-context";
import { isGeminiConfigured } from "@/lib/receipt-parser";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const ctx = await resolvePantryContext();
  if (!ctx) {
    redirect("/login");
  }

  const [
    initialItems,
    initialProducts,
    initialScans,
    initialRecipes,
    initialPreferences,
    initialWeeklyPlan,
    initialGroceryState,
  ] = await Promise.all([
    ctx.repo.listInventory(),
    ctx.repo.listProducts(),
    ctx.repo.listReceiptScans(10),
    ctx.repo.listRecipes(),
    ctx.repo.getCookingPreferences(),
    ctx.repo.listWeeklyPlan(),
    ctx.repo.getGroceryListState(),
  ]);

  return (
    <PantryApp
      initialItems={initialItems}
      initialProducts={initialProducts}
      initialScans={initialScans}
      initialRecipes={initialRecipes}
      initialPreferences={initialPreferences}
      initialWeeklyPlan={initialWeeklyPlan}
      initialGroceryState={initialGroceryState}
      initialGeminiConfigured={isGeminiConfigured()}
      storageMode={ctx.mode}
      authEnabled={isSupabaseAuthConfigured() || isAuthEnabled()}
      userEmail={ctx.userEmail}
    />
  );
}
