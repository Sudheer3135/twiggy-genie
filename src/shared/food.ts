// Food words that the page, the chat and the safety rules all use.
export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"] as const;
export type Diet = (typeof DIETS)[number];
export type Allergen = (typeof ALLERGENS)[number];
export type VegType = "veg" | "egg" | "nonveg";

// The dish fields Genie may use. Restaurant descriptions are left out on purpose: they are untrusted text.
export type DishFacts = {
  id: string; name: string; restaurant_id: string; restaurant: string; price: number; veg_type: VegType;
  jain_friendly: boolean; spice_level: number; listed_allergens: string[]; rating: number; eta_minutes: number;
};
