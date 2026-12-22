// The one place that decides if a person may eat a dish. Pure functions, no database, no AI.
import { AppError } from "../errors.ts";

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"] as const;
export type Diet = (typeof DIETS)[number];
export type Allergen = (typeof ALLERGENS)[number];
export type VegType = "veg" | "egg" | "nonveg";

export type DishFacts = { id: string; name: string; vegType: VegType; jainFriendly: boolean; allergens: string[] };
export type Restrictions = { diet: Diet; allergens: Allergen[] };

const ALIASES: Record<string, Allergen[]> = {
  peanuts: ["peanut"], groundnut: ["peanut"], groundnuts: ["peanut"], moongfali: ["peanut"], mungfali: ["peanut"],
  nut: ["peanut", "tree_nut"], nuts: ["peanut", "tree_nut"], // unclear word, so block both
  tree_nuts: ["tree_nut"], almond: ["tree_nut"], almonds: ["tree_nut"], cashew: ["tree_nut"], cashews: ["tree_nut"],
  milk: ["dairy"], lactose: ["dairy"], // avoids all dairy; a lactose-free dish is NOT treated as dairy-free
  wheat: ["gluten"], soya: ["soy"], soybean: ["soy"], eggs: ["egg"],
  prawn: ["shellfish"], prawns: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], lobster: ["shellfish"],
};

// Every word we understand, used to read "no peanuts" from chat.
export const ALLERGEN_WORDS: string[] = [...ALLERGENS, ...Object.keys(ALIASES)];

export function normalizeAllergens(words: string[]): Allergen[] {
  const found = new Set<Allergen>();
  for (const word of words) {
    const key = word.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const matches = (ALLERGENS as readonly string[]).includes(key)
      ? [key as Allergen]
      : Object.hasOwn(ALIASES, key) ? ALIASES[key] : undefined;
    // Ignoring an unknown allergen would be dangerous, so we refuse it loudly.
    if (!matches) throw new AppError("INVALID_INPUT", `Unknown allergen. Use one of: ${ALLERGENS.join(", ")}`);
    for (const match of matches) found.add(match);
  }
  return [...found].sort();
}

// Backup for a menu row whose allergen list forgot an obvious ingredient.
const NAME_HINTS: [RegExp, Allergen][] = [
  [/\b(prawns?|shrimps?|crabs?|lobsters?)\b/i, "shellfish"],
  [/\beggs?\b/i, "egg"],
  [/\bpeanuts?\b/i, "peanut"],
  [/\b(paneer|cheese|butter|rasmalai)\b/i, "dairy"],
];

export function effectiveAllergens(dish: DishFacts): Set<string> {
  const all = new Set(dish.allergens);
  if (dish.vegType === "egg") all.add("egg");
  for (const [pattern, allergen] of NAME_HINTS) if (pattern.test(dish.name)) all.add(allergen);
  return all;
}

function dietAllows(diet: Diet, dish: DishFacts, allergens: Set<string>): boolean {
  if (diet === "nonveg") return true;
  if (allergens.has("shellfish")) return false;
  if (diet === "eggetarian") return dish.vegType === "veg" || dish.vegType === "egg";
  const vegetarian = dish.vegType === "veg" && !allergens.has("egg");
  return diet === "jain" ? vegetarian && dish.jainFriendly : vegetarian;
}

export type Conflict = { code: "DIET_CONFLICT" | "ALLERGEN_CONFLICT"; message: string; details: Record<string, unknown> };

export function findConflict(person: Restrictions, dish: DishFacts): Conflict | null {
  const contains = effectiveAllergens(dish);
  const hits = person.allergens.filter((allergen) => contains.has(allergen));
  if (hits.length > 0) {
    return {
      code: "ALLERGEN_CONFLICT",
      message: `${dish.name} conflicts with your allergy: ${hits.join(", ")}.`,
      details: { dish_id: dish.id, allergens: hits },
    };
  }
  if (!dietAllows(person.diet, dish, contains)) {
    return {
      code: "DIET_CONFLICT",
      message: `${dish.name} does not fit your ${person.diet} diet.`,
      details: { dish_id: dish.id, diet: person.diet },
    };
  }
  return null;
}

export function assertAllowed(person: Restrictions, dish: DishFacts): void {
  const conflict = findConflict(person, dish);
  if (conflict) throw new AppError(conflict.code, conflict.message, conflict.details);
}
