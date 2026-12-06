import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  computeLocationTransition,
  computeOpenedTransition,
  inferShelfLifeFromName,
} from "../shelf-life.ts";
import { resetDbForTests } from "../db.ts";
import {
  addInventoryItem,
  addReceiptItemsBatch,
  exportAllData,
  getProductById,
  getSuggestionsForQuery,
  importExportedData,
  listInventory,
  listProducts,
  listReceiptScans,
  markItemOpened,
  moveItemLocation,
  updateProduct,
} from "../repository.ts";
import { getDemoReceiptResult, normalizeParsedReceipt } from "../receipt-parser.ts";
import {
  createSessionToken,
  verifyInviteCode,
  verifyPassword,
  verifySessionToken,
} from "../auth.ts";
import { formatCountdown } from "../format.ts";
import { buildStarterSpiceInput, STARTER_SPICE_GROUPS } from "../spices.ts";
import { normalizeSupabaseUrl } from "../supabase/config.ts";

describe("shelf-life engine", () => {
  it("infers sensible rules for known grocery items", () => {
    const oatMilk = inferShelfLifeFromName("Organic Oat Milk");
    assert.equal(oatMilk.source, "preset");
    assert.equal(oatMilk.defaultLocation, "fridge");
    assert.equal(oatMilk.openedFridgeDays, 7);
    assert.equal(oatMilk.refrigerateAfterOpening, true);

    const sauce = inferShelfLifeFromName("Rao's Marinara Pasta Sauce");
    assert.equal(sauce.defaultLocation, "pantry");
    assert.equal(sauce.refrigerateAfterOpening, true);
    assert.equal(sauce.openedFridgeDays, 5);
  });

  it("moves refrigerate-after-opening pantry items to fridge and recalculates expiry", () => {
    const sauceRules = inferShelfLifeFromName("Pasta Sauce");
    const transition = computeOpenedTransition({
      rules: sauceRules,
      currentLocation: "pantry",
      printedExpirationDate: "2027-06-01",
      openedAt: "2026-12-05",
    });

    assert.equal(transition.movedToFridge, true);
    assert.equal(transition.newLocation, "fridge");
    assert.equal(transition.effectiveExpirationDate, addDays("2026-12-05", 5));
    assert.equal(transition.expirationSource, "opened_rule");
  });

  it("never extends past printed expiration when opening in fridge", () => {
    const milkRules = inferShelfLifeFromName("Milk");
    const transition = computeOpenedTransition({
      rules: milkRules,
      currentLocation: "fridge",
      printedExpirationDate: "2026-12-07",
      openedAt: "2026-12-05",
    });

    assert.equal(transition.effectiveExpirationDate, "2026-12-07");
    assert.equal(transition.expirationSource, "printed");
  });

  it("extends expiration when moving to freezer and shortens when thawing", () => {
    const chicken = inferShelfLifeFromName("Chicken Breast");
    const frozen = computeLocationTransition({
      rules: chicken,
      fromLocation: "fridge",
      toLocation: "freezer",
      isOpened: false,
      printedExpirationDate: "2026-12-07",
      currentEffectiveDate: "2026-12-07",
      transitionDate: "2026-12-05",
    });

    assert.equal(frozen.expirationSource, "frozen_rule");
    assert.equal(frozen.effectiveExpirationDate, addDays("2026-12-05", 270));

    const thawed = computeLocationTransition({
      rules: chicken,
      fromLocation: "freezer",
      toLocation: "fridge",
      isOpened: false,
      printedExpirationDate: "2026-12-07",
      currentEffectiveDate: frozen.effectiveExpirationDate,
      transitionDate: "2027-01-10",
    });

    assert.equal(thawed.expirationSource, "thawed_rule");
    assert.equal(thawed.effectiveExpirationDate, addDays("2027-01-10", 2));
  });

  it("infers realistic spice & seasoning shelf lives without colliding with fresh produce", () => {
    const salt = inferShelfLifeFromName("Kosher Salt");
    assert.equal(salt.category, "spices");
    assert.equal(salt.defaultLocation, "pantry");
    assert.equal(salt.pantryDays, null);
    assert.equal(salt.openedPantryDays, null);

    const cumin = inferShelfLifeFromName("Ground Cumin");
    assert.equal(cumin.category, "spices");
    assert.equal(cumin.defaultUnit, "jar");
    assert.equal(cumin.pantryDays, 1095);
    assert.equal(cumin.openedPantryDays, 730);
    assert.equal(cumin.refrigerateAfterOpening, false);

    const oregano = inferShelfLifeFromName("Dried Oregano");
    assert.equal(oregano.category, "spices");
    assert.equal(oregano.pantryDays, 730);
    assert.equal(oregano.openedPantryDays, 365);

    const peppercorns = inferShelfLifeFromName("Black Peppercorns");
    assert.equal(peppercorns.category, "spices");
    assert.equal(peppercorns.pantryDays, 1460);

    // Ensure spice keywords don't hijack fresh produce
    assert.equal(inferShelfLifeFromName("Garlic Powder").category, "spices");
    assert.equal(inferShelfLifeFromName("Garlic").category, "produce");
    assert.equal(inferShelfLifeFromName("Bell Pepper").category, "produce");

    // Ensure every starter spice builds a valid spice input
    for (const group of STARTER_SPICE_GROUPS) {
      for (const item of group.items) {
        const input = buildStarterSpiceInput(item.name, item.unit);
        assert.equal(input.category, "spices");
        assert.equal(input.location, "pantry");
      }
    }

    assert.equal(formatCountdown(null), "No expiry");
    assert.equal(formatCountdown(730), "2yr left");
    assert.equal(formatCountdown(1095), "3yr left");
  });
});

describe("pantry repository (SQLite mode)", () => {
  beforeEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.PANTRY_DB_PATH = ":memory:";
    resetDbForTests();
  });

  it("remembers product shelf-life customizations on subsequent adds", async () => {
    const first = await addInventoryItem({
      name: "Oatly Oat Milk",
      quantity: 1,
      location: "fridge",
      openedFridgeDays: 10,
      aliases: ["OATLY BARISTA"],
    });

    assert.equal(first.product.openedFridgeDays, 10);

    const suggestions = await getSuggestionsForQuery("oatly");
    assert.equal(suggestions[0]?.source, "catalog");
    assert.equal(suggestions[0]?.openedFridgeDays, 10);

    const second = await addInventoryItem({
      name: "OATLY BARISTA",
      quantity: 2,
      addedAt: "2026-12-05",
    });
    assert.equal(second.productId, first.productId);
    assert.equal(second.product.openedFridgeDays, 10);
  });

  it("updates expiration when marking opened and moving locations", async () => {
    const jar = await addInventoryItem({
      name: "Pasta Sauce",
      quantity: 1,
      location: "pantry",
      addedAt: "2026-12-05",
      printedExpirationDate: "2027-08-01",
    });
    assert.equal(jar.location, "pantry");
    assert.equal(jar.effectiveExpirationDate, "2027-08-01");

    const opened = await markItemOpened(jar.id, { openedAt: "2026-12-05" });
    assert.ok(opened);
    assert.equal(opened.movedToFridge, true);
    assert.equal(opened.item.location, "fridge");
    assert.equal(opened.item.effectiveExpirationDate, "2026-12-10");

    const frozen = await moveItemLocation(jar.id, "freezer", "2026-12-06");
    assert.ok(frozen);
    assert.equal(frozen.location, "freezer");
    assert.equal(frozen.expirationSource, "frozen_rule");
    assert.equal(frozen.effectiveExpirationDate, addDays("2026-12-06", 180));
  });

  it("supports instant search across names, aliases, and locations", async () => {
    const item = await addInventoryItem({
      name: "Rao's Marinara",
      location: "pantry",
      aliases: ["pasta sauce", "RAOS MARINARA"],
    });
    await updateProduct(item.productId, { notes: "Great for quick pasta nights" });

    assert.equal((await listInventory({ query: "pasta" })).length, 1);
    assert.equal((await listInventory({ query: "marinara" })).length, 1);
    assert.equal((await listInventory({ query: "milk" })).length, 0);
  });

  it("matches receipt items against catalog and learns new store aliases on commit", async () => {
    const existingMilk = await addInventoryItem({
      name: "Oat Milk",
      quantity: 1,
      location: "fridge",
      openedFridgeDays: 9,
    });

    const parsed = normalizeParsedReceipt(
      {
        storeName: "Trader Joe's",
        purchasedAt: "2026-12-05",
        items: [
          {
            rawLine: "TJ ORG OAT BEV 64OZ",
            name: "Oat Milk",
            quantity: 2,
            unit: "carton",
            location: "fridge",
            category: "beverages",
            isFood: true,
          },
          {
            rawLine: "ORG HVY WHP CRM",
            name: "Organic Heavy Cream",
            quantity: 1,
            unit: "carton",
            location: "fridge",
            category: "dairy",
            isFood: true,
          },
          {
            rawLine: "PAPER TOWELS 6PK",
            name: "Paper Towels",
            quantity: 1,
            unit: "pack",
            location: "pantry",
            category: "other",
            isFood: false,
          },
        ],
      },
      await listProducts(),
      "gemini"
    );

    assert.equal(parsed.items[0].matchedFromCatalog, true);
    assert.equal(parsed.items[0].matchedProductId, existingMilk.productId);
    assert.equal(parsed.items[0].openedFridgeDays, 9);
    assert.equal(parsed.items[2].isFood, false);

    const selected = parsed.items.filter((i) => i.isFood);
    const committed = await addReceiptItemsBatch({
      storeName: parsed.storeName,
      purchasedAt: parsed.purchasedAt,
      items: selected,
    });

    assert.equal(committed.items.length, 2);
    assert.equal(committed.scan.storeName, "Trader Joe's");
    assert.equal((await listReceiptScans()).length, 1);

    const updatedMilk = (await getProductById(existingMilk.productId))!;
    assert.ok(updatedMilk.aliases.includes("TJ ORG OAT BEV 64OZ"));

    const nextScan = getDemoReceiptResult(await listProducts());
    const matchedMilk = nextScan.items.find((i) => i.rawLine === "TJ ORG OAT BEV 64OZ");
    assert.equal(matchedMilk?.matchedFromCatalog, true);
    assert.equal(matchedMilk?.matchedProductId, existingMilk.productId);
  });

  it("round-trips JSON export and import into a fresh database", async () => {
    await addInventoryItem({
      name: "Oat Milk",
      quantity: 2,
      location: "fridge",
      aliases: ["TJ ORG OAT BEV"],
      openedFridgeDays: 8,
    });
    const backup = await exportAllData();

    // Reset to empty database and import backup
    resetDbForTests();
    assert.equal((await listInventory()).length, 0);

    const imported = await importExportedData(backup);
    assert.equal(imported.productsImported, 1);
    assert.equal(imported.itemsImported, 1);

    const restored = await listInventory();
    assert.equal(restored.length, 1);
    assert.equal(restored[0].product.openedFridgeDays, 8);
    assert.ok(restored[0].product.aliases.includes("TJ ORG OAT BEV"));
  });

  it("separates spices from regular pantry items and sorts spices A-Z", async () => {
    await addInventoryItem({
      name: "Pasta",
      location: "pantry",
      addedAt: "2026-12-05",
    });
    await addInventoryItem(buildStarterSpiceInput("Smoked Paprika", "jar"));
    await addInventoryItem(buildStarterSpiceInput("Kosher Salt", "box"));
    await addInventoryItem(buildStarterSpiceInput("Ground Cumin", "jar"));

    const pantryOnly = await listInventory({ location: "pantry" });
    assert.deepEqual(
      pantryOnly.map((i) => i.product.name),
      ["Pasta"]
    );

    const spicesOnly = await listInventory({ location: "spices" });
    assert.deepEqual(
      spicesOnly.map((i) => i.product.name),
      ["Ground Cumin", "Kosher Salt", "Smoked Paprika"]
    );

    const salt = spicesOnly.find((i) => i.product.name === "Kosher Salt")!;
    assert.equal(salt.effectiveExpirationDate, null);
    assert.equal(salt.freshnessStatus, "no_date");

    // All items includes spices, and search finds spices by name or category label
    const all = await listInventory({ location: "all" });
    assert.equal(all.length, 4);
    assert.equal((await listInventory({ query: "seasonings" })).length, 3);
    assert.equal((await listInventory({ query: "cumin" })).length, 1);

    // Receipt parser preserves spices category
    const parsed = normalizeParsedReceipt(
      {
        storeName: "Trader Joe's",
        purchasedAt: "2026-12-05",
        items: [
          {
            rawLine: "TJ SMOKED PAPRIKA",
            name: "Smoked Paprika",
            quantity: 1,
            unit: "jar",
            location: "pantry",
            category: "spices",
            isFood: true,
          },
          {
            rawLine: "TJ GARAM MASALA",
            name: "Garam Masala",
            quantity: 1,
            unit: "jar",
            location: "pantry",
            category: "spices",
            isFood: true,
          },
        ],
      },
      await listProducts(),
      "gemini"
    );
    assert.equal(parsed.items[0].category, "spices");
    assert.equal(parsed.items[1].category, "spices");
    assert.equal(parsed.items[1].pantryDays, 1095);
  });
});

describe("single-user password lock", () => {
  const prevPassword = process.env.PANTRY_ACCESS_PASSWORD;

  afterEach(() => {
    if (prevPassword === undefined) {
      delete process.env.PANTRY_ACCESS_PASSWORD;
    } else {
      process.env.PANTRY_ACCESS_PASSWORD = prevPassword;
    }
  });

  it("verifies passwords and signed session tokens accurately", async () => {
    process.env.PANTRY_ACCESS_PASSWORD = "my-secret-pantry-pass";

    assert.equal(await verifyPassword("my-secret-pantry-pass"), true);
    assert.equal(await verifyPassword("wrong-pass"), false);

    const now = Date.UTC(2026, 11, 5, 12, 0, 0);
    const token = await createSessionToken(now);
    assert.equal(await verifySessionToken(token, now + 1000), true);

    // Tampered token is rejected
    assert.equal(await verifySessionToken(`${token}a`, now + 1000), false);

    // Expired token (91 days later) is rejected
    const ninetyOneDaysLater = now + 91 * 24 * 60 * 60 * 1000;
    assert.equal(await verifySessionToken(token, ninetyOneDaysLater), false);
  });

  it("verifies invite codes case-insensitively and rejects wrong codes", async () => {
    const prevInvite = process.env.PANTRY_INVITE_CODE;
    process.env.PANTRY_INVITE_CODE = "DGTL";
    try {
      assert.equal(await verifyInviteCode("DGTL"), true);
      assert.equal(await verifyInviteCode("dgtl"), true);
      assert.equal(await verifyInviteCode("  Dgtl  "), true);
      assert.equal(await verifyInviteCode("WRONG"), false);
      assert.equal(await verifyInviteCode(""), false);
    } finally {
      if (prevInvite === undefined) {
        delete process.env.PANTRY_INVITE_CODE;
      } else {
        process.env.PANTRY_INVITE_CODE = prevInvite;
      }
    }
  });
});

describe("supabase URL normalization", () => {
  it("strips /rest/v1 paths and converts dashboard URLs to project origin", () => {
    assert.equal(
      normalizeSupabaseUrl("https://abc123.supabase.co/rest/v1"),
      "https://abc123.supabase.co"
    );
    assert.equal(
      normalizeSupabaseUrl("https://abc123.supabase.co/rest/v1/"),
      "https://abc123.supabase.co"
    );
    assert.equal(
      normalizeSupabaseUrl("https://supabase.com/dashboard/project/abc123/settings/api"),
      "https://abc123.supabase.co"
    );
    assert.equal(
      normalizeSupabaseUrl("abc123.supabase.co"),
      "https://abc123.supabase.co"
    );
  });
});
