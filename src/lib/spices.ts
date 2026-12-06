import { inferShelfLifeFromName } from "./shelf-life.ts";
import type { AddInventoryInput } from "./types.ts";

export interface StarterSpiceGroup {
  id: string;
  label: string;
  items: {
    name: string;
    unit?: string;
  }[];
}

export const STARTER_SPICE_GROUPS: StarterSpiceGroup[] = [
  {
    id: "essentials",
    label: "Essentials",
    items: [
      { name: "Kosher Salt", unit: "box" },
      { name: "Sea Salt", unit: "jar" },
      { name: "Black Peppercorns", unit: "jar" },
      { name: "Garlic Powder", unit: "jar" },
      { name: "Onion Powder", unit: "jar" },
      { name: "Red Pepper Flakes", unit: "jar" },
    ],
  },
  {
    id: "everyday",
    label: "Everyday Spices",
    items: [
      { name: "Ground Cumin", unit: "jar" },
      { name: "Smoked Paprika", unit: "jar" },
      { name: "Paprika", unit: "jar" },
      { name: "Chili Powder", unit: "jar" },
      { name: "Cayenne Pepper", unit: "jar" },
      { name: "Ground Coriander", unit: "jar" },
      { name: "Ground Turmeric", unit: "jar" },
      { name: "Curry Powder", unit: "jar" },
      { name: "Garam Masala", unit: "jar" },
    ],
  },
  {
    id: "herbs",
    label: "Dried Herbs",
    items: [
      { name: "Dried Oregano", unit: "jar" },
      { name: "Dried Thyme", unit: "jar" },
      { name: "Dried Basil", unit: "jar" },
      { name: "Dried Rosemary", unit: "jar" },
      { name: "Bay Leaves", unit: "jar" },
      { name: "Italian Seasoning", unit: "jar" },
    ],
  },
  {
    id: "baking",
    label: "Baking & Warm",
    items: [
      { name: "Ground Cinnamon", unit: "jar" },
      { name: "Ground Nutmeg", unit: "jar" },
      { name: "Ground Ginger", unit: "jar" },
      { name: "Ground Cloves", unit: "jar" },
      { name: "Vanilla Extract", unit: "bottle" },
      { name: "Baking Soda", unit: "box" },
    ],
  },
  {
    id: "blends",
    label: "Blends & Finishing",
    items: [
      { name: "Everything Bagel Seasoning", unit: "jar" },
      { name: "Taco Seasoning", unit: "jar" },
      { name: "Cajun Seasoning", unit: "jar" },
      { name: "Lemon Pepper", unit: "jar" },
      { name: "Za'atar", unit: "jar" },
      { name: "Furikake", unit: "jar" },
      { name: "Tajín", unit: "bottle" },
    ],
  },
];

export function buildStarterSpiceInput(name: string, unit?: string): AddInventoryInput {
  const inferred = inferShelfLifeFromName(name, "spices");
  return {
    name,
    quantity: 1,
    unit: unit ?? inferred.defaultUnit,
    location: "pantry",
    category: "spices",
    pantryDays: inferred.pantryDays,
    fridgeDays: inferred.fridgeDays,
    freezerDays: inferred.freezerDays,
    openedPantryDays: inferred.openedPantryDays,
    openedFridgeDays: inferred.openedFridgeDays,
    refrigerateAfterOpening: false,
  };
}
