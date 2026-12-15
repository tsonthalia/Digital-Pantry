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
  listProducts,
  listRecipes,
  listWeeklyPlan,
  removeWeeklyPlanItem,
  updateCookingPreferences,
  updateGroceryListState,
  updateRecipe,
  updateWeeklyPlanItem,
} from "../repository.ts";
import {
  buildPutAwayDraftsFromCheckedGroceries,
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
import {
  generatePersonalizedRecipes,
  isTooSimilarRecipeTitle,
} from "../recipes-ai.ts";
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
        parseIngredientLine("2 cups warm water"),
        parseIngredientLine("1 cup coconut water"),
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

    assert.ok(!grocery.needToBuy.some(item => item.key === "water"));
    assert.ok(grocery.needToBuy.some(item => item.key === "coconut water"));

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

  it("supports plan-only generated recipes, prevents duplicates, and promotes to Recipe Book on demand", async () => {
    const planOnly = await createRecipe({
      title: "Smoky Black Bean & Quinoa Chili Bowls",
      servings: 2,
      sourceType: "ai_generated",
      inBook: false,
      ingredients: [parseIngredientLine("1 can black beans"), parseIngredientLine("1 cup quinoa")],
      instructions: ["Simmer beans and quinoa with spices."],
    });

    assert.equal(planOnly.inBook, false);
    // Plan-only recipes do not clutter the Recipe Book
    assert.equal((await listRecipes()).length, 0);
    assert.equal((await listRecipes({ includePlanOnly: true })).length, 1);

    // Rapid duplicate submit of the same AI recipe returns the existing record without duplicating
    const duplicateAttempt = await createRecipe({
      title: "Smoky Black Bean & Quinoa Chili Bowls",
      servings: 2,
      sourceType: "ai_generated",
      inBook: false,
      ingredients: [parseIngredientLine("1 can black beans"), parseIngredientLine("1 cup quinoa")],
      instructions: ["Simmer beans and quinoa with spices."],
    });
    assert.equal(duplicateAttempt.id, planOnly.id);
    assert.equal((await listRecipes({ includePlanOnly: true })).length, 1);

    // Adding it to weekly plan works even when not in Recipe Book
    const planEntry = await addRecipeToWeeklyPlan({ recipeId: planOnly.id, servings: 2 });
    const plan = await listWeeklyPlan();
    assert.equal(plan.length, 1);
    assert.equal(plan[0].recipe.inBook, false);

    // Promoting to Recipe Book moves it into listRecipes() without duplicating
    const promoted = await updateRecipe(planOnly.id, { inBook: true });
    assert.ok(promoted);
    assert.equal(promoted.inBook, true);
    assert.equal((await listRecipes()).length, 1);

    // Removing a saved Recipe Book item from weekly plan keeps it in the Recipe Book
    await removeWeeklyPlanItem(planEntry.id);
    assert.equal((await listWeeklyPlan()).length, 0);
    assert.equal((await listRecipes()).length, 1);

    // Removing a temporary (inBook=false) recipe from weekly plan cleans up the orphan recipe
    const temp = await createRecipe({
      title: "Temporary Weeknight Stir Fry",
      servings: 2,
      sourceType: "ai_generated",
      inBook: false,
      ingredients: [parseIngredientLine("1 bag mixed vegetables")],
      instructions: ["Stir fry until tender."],
    });
    const tempEntry = await addRecipeToWeeklyPlan({ recipeId: temp.id, servings: 2 });
    await removeWeeklyPlanItem(tempEntry.id);
    assert.equal((await listRecipes({ includePlanOnly: true })).length, 1);
  });

  it("avoids repeating recipes across swaps and automatically retries Gemini duplicates", async () => {
    assert.equal(
      isTooSimilarRecipeTitle(
        "Crispy Trader Joe's Tofu & Peanut Edamame Noodle Bowl",
        "Tofu Peanut Edamame Noodles"
      ),
      true
    );
    assert.equal(
      isTooSimilarRecipeTitle("Smoky Black Bean & Quinoa Chili Bowls", "Black Bean Quinoa Chili"),
      true
    );
    assert.equal(
      isTooSimilarRecipeTitle("Chicken Spinach Pasta", "Chicken Tikka Masala"),
      false
    );

    const prefs = await updateCookingPreferences({
      preferredStores: ["Trader Joe's"],
      dietaryPreferences: ["Vegetarian"],
    });

    // Demo mode should return distinct vegetarian dishes across consecutive swaps
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const seen: string[] = [];
      for (let i = 0; i < 4; i++) {
        const res = await generatePersonalizedRecipes({
          request: { count: 1, servings: 2, excludeTitles: seen },
          preferences: prefs,
          inventory: [],
          existingRecipes: [],
        });
        assert.equal(res.recipes.length, 1);
        const title = res.recipes[0].title;
        assert.equal(
          seen.some((prev) => isTooSimilarRecipeTitle(prev, title)),
          false,
          `Expected fresh recipe on swap #${i + 1}, got repeat "${title}"`
        );
        assert.equal(
          res.recipes[0].ingredients.some((ing) => ing.category === "meat_seafood"),
          false
        );
        seen.push(title);
      }
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }

    // Gemini mode: when attempt 1 returns a near-duplicate of an excluded dish, retry automatically
    process.env.GEMINI_API_KEY = "test-gemini-key";
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls++;
      const recipeTitle =
        calls === 1
          ? "Crispy Tofu & Peanut Edamame Noodles" // near-duplicate of excluded title
          : "Mediterranean Halloumi & Roasted Pepper Pita Melts"; // genuinely fresh
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      recipes: [
                        {
                          title: recipeTitle,
                          description: "Delicious test meal",
                          categories: ["Dinner", "Vegetarian"],
                          servings: 2,
                          prepMinutes: 10,
                          cookMinutes: 15,
                          whyThisFits: "Great fit for your week.",
                          usesPantryItems: [],
                          ingredients: [
                            {
                              name: "Halloumi Cheese",
                              quantity: 8,
                              unit: "oz",
                              notes: null,
                              category: "dairy",
                              optional: false,
                              rawText: "8 oz halloumi cheese",
                            },
                          ],
                          instructions: ["Cook and enjoy."],
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    try {
      const result = await generatePersonalizedRecipes({
        request: {
          count: 1,
          servings: 2,
          excludeTitles: ["Crispy Trader Joe's Tofu & Peanut Edamame Noodle Bowl"],
        },
        preferences: prefs,
        inventory: [],
        existingRecipes: [],
        fetchImpl: mockFetch,
      });
      assert.equal(calls, 2);
      assert.equal(result.mode, "gemini");
      assert.equal(result.recipes.length, 1);
      assert.equal(result.recipes[0].title, "Mediterranean Halloumi & Roasted Pepper Pita Melts");
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      else delete process.env.GEMINI_API_KEY;
    }
  });

  it("builds smart pantry/fridge put-away drafts from checked shopping list items", async () => {
    await addInventoryItem({
      name: "Oat Milk",
      quantity: 1,
      unit: "carton",
      location: "fridge",
    });

    const recipe = await createRecipe({
      title: "Garlic Tofu Stir Fry",
      servings: 2,
      ingredients: [
        parseIngredientLine("1 lb firm tofu"),
        parseIngredientLine("2 tbsp soy sauce"),
        parseIngredientLine("2 cups broccoli florets"),
      ],
      instructions: ["Stir fry tofu and broccoli with soy sauce."],
    });
    await addRecipeToWeeklyPlan({ recipeId: recipe.id, servings: 2 });

    const plan = await listWeeklyPlan();
    const inventory = await listInventory();
    const products = await listProducts();

    const groceryState = await updateGroceryListState({
      checkedKeys: [
        canonicalizeIngredientName("firm tofu"),
        canonicalizeIngredientName("soy sauce"),
      ],
      manualItems: [
        {
          id: "m-checked",
          name: "Oat Milk",
          quantity: 2,
          unit: "carton",
          category: "beverages",
          checked: true,
          notes: null,
        },
        {
          id: "m-unchecked",
          name: "Bananas",
          quantity: 1,
          unit: "bunch",
          category: "produce",
          checked: false,
          notes: null,
        },
      ],
    });

    const groceryList = computeWeeklyGroceryList({
      planItems: plan,
      inventory,
      groceryState,
    });

    const drafts = buildPutAwayDraftsFromCheckedGroceries({ groceryList, products });
    // Includes 2 checked recipe items + 1 checked manual item; excludes unchecked broccoli & bananas
    assert.equal(drafts.length, 3);

    const tofuDraft = drafts.find((d) => d.name.toLowerCase().includes("tofu"));
    assert.ok(tofuDraft);
    assert.equal(tofuDraft.quantity, 1);
    assert.equal(tofuDraft.unit, "lb");
    assert.equal(tofuDraft.location, "fridge");

    const soyDraft = drafts.find((d) => d.name.toLowerCase().includes("soy sauce"));
    assert.ok(soyDraft);
    // "2 tbsp" is a cooking measure, so put-away defaults to 1 bottle with a recipeAmountHint
    assert.equal(soyDraft.quantity, 1);
    assert.equal(soyDraft.unit, "bottle");
    assert.equal(soyDraft.location, "pantry");
    assert.equal(soyDraft.recipeAmountHint, "2 tbsp");

    const oatDraft = drafts.find((d) => d.name === "Oat Milk");
    assert.ok(oatDraft);
    assert.equal(oatDraft.matchedFromCatalog, true);
    assert.equal(oatDraft.location, "fridge");
    assert.equal(oatDraft.quantity, 2);
    assert.equal(oatDraft.unit, "carton");
  });
});
