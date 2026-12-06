import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { resetDbForTests } from "../db.ts";
import {
  addInventoryItem,
  addRecipeToWeeklyPlan,
  clearWeeklyPlan,
  createRecipe,
  deleteRecipe,
  exportAllData,
  getCookingPreferences,
  getGroceryListState,
  importExportedData,
  listInventory,
  listRecipes,
  listWeeklyPlan,
  updateCookingPreferences,
  updateGroceryListState,
  updateRecipe,
  updateWeeklyPlanItem,
} from "../repository.ts";
import {
  canonicalizeIngredientName,
  computeRecipePantryCoverage,
  computeWeeklyGroceryList,
  formatGroceryListAsText,
} from "../grocery-list.ts";
import {
  extractRecipeFromHtmlJsonLd,
  parseIngredientLine,
  parseIsoDurationMinutes,
  parseRecipeFromPlainTextHeuristic,
} from "../recipe-importer.ts";
import { generatePersonalizedRecipes } from "../recipes-ai.ts";
import { CATEGORY_LABELS } from "../types.ts";

describe("recipe importer & parser", () => {
  it("parses fractions, units, prep notes, and optional tags from ingredient lines", () => {
    const spin = parseIngredientLine("2 1/2 cups fresh baby spinach, roughly chopped");
    assert.equal(spin.quantity, 2.5);
    assert.equal(spin.unit, "cups");
    assert.equal(spin.name, "fresh baby spinach");
    assert.equal(spin.notes, "roughly chopped");
    assert.equal(spin.category, "produce");
    assert.equal(spin.optional, false);

    const opt = parseIngredientLine("1 tbsp chili onion crunch (optional)");
    assert.equal(opt.quantity, 1);
    assert.equal(opt.unit, "tbsp");
    assert.equal(opt.optional, true);
  });

  it("extracts schema.org/Recipe from HTML JSON-LD blocks including @graph", () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              { "@type": "WebSite", "name": "Test Kitchen" },
              {
                "@type": "Recipe",
                "name": "Trader Joe's Gnocchi Skillet",
                "description": "Fast 15-minute cauliflower gnocchi dinner.",
                "recipeYield": "2 servings",
                "prepTime": "PT5M",
                "cookTime": "PT15M",
                "recipeCategory": ["Dinner", "Weeknight"],
                "recipeIngredient": [
                  "1 bag cauliflower gnocchi",
                  "2 cups baby spinach",
                  "1 jar marinara sauce"
                ],
                "recipeInstructions": [
                  { "@type": "HowToStep", "text": "Saute gnocchi until golden." },
                  { "@type": "HowToStep", "text": "Simmer with sauce and spinach." }
                ]
              }
            ]
          }
        </script>
      </head><body></body></html>
    `;

    const draft = extractRecipeFromHtmlJsonLd(html, "https://www.example.com/recipes/gnocchi");
    assert.ok(draft);
    assert.equal(draft.title, "Trader Joe's Gnocchi Skillet");
    assert.equal(draft.servings, 2);
    assert.equal(draft.prepMinutes, 5);
    assert.equal(draft.cookMinutes, 15);
    assert.equal(draft.ingredients.length, 3);
    assert.equal(draft.instructions.length, 2);
    assert.equal(draft.sourceType, "url_import");
    assert.equal(draft.sourceName, "example.com");
    assert.equal(parseIsoDurationMinutes("PT1H20M"), 80);
  });

  it("parses plain pasted recipe text into structured ingredients and steps", () => {
    const text = `
      Lemon Garlic Chicken Bowls
      Servings: 2
      Prep time: 10 min
      Cook time: 20 min

      Ingredients:
      - 1 lb chicken breast, diced
      - 2 cups baby spinach
      - 1 cup jasmine rice

      Instructions:
      1. Cook jasmine rice according to package instructions.
      2. Sear chicken until golden and toss with spinach.
    `;

    const draft = parseRecipeFromPlainTextHeuristic(text);
    assert.equal(draft.title, "Lemon Garlic Chicken Bowls");
    assert.equal(draft.servings, 2);
    assert.equal(draft.prepMinutes, 10);
    assert.equal(draft.cookMinutes, 20);
    assert.equal(draft.ingredients.length, 3);
    assert.equal(draft.instructions.length, 2);
  });
});

describe("recipe repository, preferences & weekly grocery matching (SQLite)", () => {
  beforeEach(() => {
    process.env.PANTRY_DB_PATH = ":memory:";
    resetDbForTests();
  });

  afterEach(() => {
    resetDbForTests();
    delete process.env.PANTRY_DB_PATH;
  });

  it("stores, filters, categorizes, favorites, and deletes recipes", async () => {
    const r1 = await createRecipe({
      title: "Chicken Spinach Pasta",
      categories: ["Dinner", "Trader Joe's"],
      servings: 2,
      ingredients: [parseIngredientLine("1 lb chicken breast"), parseIngredientLine("2 cups baby spinach")],
      instructions: ["Cook pasta.", "Combine with chicken and spinach."],
    });

    const r2 = await createRecipe({
      title: "Greek Yogurt Berry Bowl",
      categories: ["Breakfast", "Quick"],
      servings: 1,
      isFavorite: true,
      ingredients: [parseIngredientLine("1 cup greek yogurt")],
      instructions: ["Spoon yogurt into bowl and top with berries."],
    });

    const dinners = await listRecipes({ category: "Dinner" });
    assert.equal(dinners.length, 1);
    assert.equal(dinners[0].id, r1.id);

    const favs = await listRecipes({ favoriteOnly: true });
    assert.equal(favs.length, 1);
    assert.equal(favs[0].id, r2.id);

    const updated = await updateRecipe(r1.id, { isFavorite: true, categories: ["Dinner", "High Protein"] });
    assert.ok(updated);
    assert.equal(updated.isFavorite, true);
    assert.deepEqual(updated.categories, ["Dinner", "High Protein"]);

    const deleted = await deleteRecipe(r2.id);
    assert.equal(deleted, true);
    assert.equal((await listRecipes()).length, 1);
  });

  it("persists cooking preferences and respects recipe count overrides in generator", async () => {
    const saved = await updateCookingPreferences({
      preferredStores: ["Trader Joe's"],
      cookSessionsPerWeek: 2,
      mealsPerSession: 2,
      defaultRecipesPerWeek: 2,
      defaultServingsPerRecipe: 2,
      dislikedIngredients: ["cilantro"],
    });

    assert.deepEqual(saved.preferredStores, ["Trader Joe's"]);
    assert.equal(saved.cookSessionsPerWeek, 2);
    assert.equal(saved.mealsPerSession, 2);

    const fetched = await getCookingPreferences();
    assert.deepEqual(fetched.preferredStores, ["Trader Joe's"]);

    // Test demo mode generation when GEMINI_API_KEY is unset
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const twoRecipes = await generatePersonalizedRecipes({
        request: {},
        preferences: fetched,
        inventory: [],
        existingRecipes: [],
      });
      assert.equal(twoRecipes.mode, "demo");
      assert.equal(twoRecipes.recipes.length, 2);

      const oneRecipe = await generatePersonalizedRecipes({
        request: { count: 1, servings: 2 },
        preferences: fetched,
        inventory: [],
        existingRecipes: [],
      });
      assert.equal(oneRecipe.recipes.length, 1);
      assert.equal(oneRecipe.recipes[0].servings, 2);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it("computes accurate missing groceries against pantry inventory without false matches", async () => {
    await addInventoryItem({
      name: "Baby Spinach",
      quantity: 1,
      unit: "bag",
      location: "fridge",
    });
    await addInventoryItem({
      name: "Chicken Broth",
      quantity: 2,
      unit: "carton",
      location: "pantry",
    });

    const pasta = await createRecipe({
      title: "Chicken Spinach Pasta",
      servings: 2,
      ingredients: [
        parseIngredientLine("1 lb chicken breast"),
        parseIngredientLine("2 cups fresh baby spinach, chopped"),
        parseIngredientLine("1 jar marinara sauce"),
        parseIngredientLine("2 cloves garlic, minced"),
      ],
      instructions: ["Cook everything together."],
    });

    const soup = await createRecipe({
      title: "Garlic Chicken Soup",
      servings: 2,
      ingredients: [
        parseIngredientLine("4 cups chicken broth"),
        parseIngredientLine("3 cloves garlic"),
        parseIngredientLine("1 bunch green onions"),
      ],
      instructions: ["Simmer broth with aromatics."],
    });

    const inventory = await listInventory();
    const coverage = computeRecipePantryCoverage(pasta, inventory);
    assert.equal(coverage.haveCount, 1); // Baby Spinach matches; Chicken Breast must NOT match Chicken Broth!
    assert.equal(coverage.missingCount, 3);

    const entry1 = await addRecipeToWeeklyPlan({ recipeId: pasta.id, servings: 4 }); // 2x scaled!
    await addRecipeToWeeklyPlan({ recipeId: soup.id, servings: 2 });

    const plan = await listWeeklyPlan();
    assert.equal(plan.length, 2);

    const groceryState = await getGroceryListState();
    const grocery = computeWeeklyGroceryList({
      planItems: plan,
      inventory,
      groceryState,
    });

    // Spinach + Chicken Broth are already in pantry
    const inPantryKeys = grocery.inPantry.map((i) => i.key);
    assert.ok(inPantryKeys.includes(canonicalizeIngredientName("baby spinach")));
    assert.ok(inPantryKeys.includes(canonicalizeIngredientName("chicken broth")));

    // Chicken breast MUST be in needToBuy (scaled to 2 lbs for 4 servings!)
    const chickenItem = grocery.needToBuy.find(
      (i) => i.key === canonicalizeIngredientName("chicken breast")
    );
    assert.ok(chickenItem);
    assert.equal(chickenItem.amountSummary, "2 lb");

    // Garlic merged across both recipes: 2*2 (scaled pasta) + 3 (soup) = 7 cloves
    const garlicItem = grocery.needToBuy.find(
      (i) => i.key === canonicalizeIngredientName("garlic")
    );
    assert.ok(garlicItem);
    assert.equal(garlicItem.amountSummary, "7 cloves");
    assert.equal(garlicItem.sources.length, 2);

    // User marks marinara as "Already have" + adds a manual item
    const updatedState = await updateGroceryListState({
      alreadyHaveKeys: [canonicalizeIngredientName("marinara sauce")],
      manualItems: [
        {
          id: "m1",
          name: "Sparkling Water",
          quantity: 1,
          unit: "pack",
          category: "beverages",
          checked: false,
          notes: null,
        },
      ],
    });

    const updatedGrocery = computeWeeklyGroceryList({
      planItems: plan,
      inventory,
      groceryState: updatedState,
    });
    assert.ok(
      updatedGrocery.inPantry.some(
        (i) => i.key === canonicalizeIngredientName("marinara sauce") && i.markedAlreadyHave
      )
    );
    assert.equal(updatedGrocery.manualItems.length, 1);

    // Plain-text formatting includes aisle headers
    const text = formatGroceryListAsText(updatedGrocery, CATEGORY_LABELS, "Trader Joe's");
    assert.ok(text.includes("Trader Joe's"));
    assert.ok(text.includes("Chicken breast") || text.includes("Chicken Breast"));

    // Marking a meal cooked removes its ingredients from the shopping list
    await updateWeeklyPlanItem(entry1.id, { cooked: true });
    const afterCook = computeWeeklyGroceryList({
      planItems: await listWeeklyPlan(),
      inventory,
      groceryState: updatedState,
    });
    assert.equal(
      afterCook.needToBuy.some((i) => i.key === canonicalizeIngredientName("chicken breast")),
      false
    );

    await clearWeeklyPlan();
    assert.equal((await listWeeklyPlan()).length, 0);
  });

  it("round-trips recipes, preferences, and weekly plan in v2 JSON export/import", async () => {
    await updateCookingPreferences({
      preferredStores: ["Trader Joe's"],
      cookSessionsPerWeek: 2,
      mealsPerSession: 2,
    });
    const recipe = await createRecipe({
      title: "Sheet Pan Salmon",
      categories: ["Dinner", "Trader Joe's"],
      servings: 2,
      ingredients: [parseIngredientLine("2 salmon fillets")],
      instructions: ["Roast at 425F for 15 minutes."],
    });
    await addRecipeToWeeklyPlan({ recipeId: recipe.id, servings: 2 });

    const exported = await exportAllData();
    assert.equal(exported.version, 2);
    assert.equal(exported.recipes.length, 1);
    assert.equal(exported.weeklyPlan.length, 1);

    resetDbForTests();
    const imported = await importExportedData(exported);
    assert.equal(imported.recipesImported, 1);
    assert.equal(imported.weeklyPlanImported, 1);

    const restoredPrefs = await getCookingPreferences();
    assert.deepEqual(restoredPrefs.preferredStores, ["Trader Joe's"]);
    assert.equal((await listRecipes()).length, 1);
    assert.equal((await listWeeklyPlan()).length, 1);
  });
});
