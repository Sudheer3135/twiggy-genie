import { expect, test } from "vitest";
import { assertWithinLimits, limitsAfterOrder, updateLimits, wantsLessSpice, whyNotDish, type Limits } from "../../src/backend/agent/limits.ts";
import type { DishFacts } from "../../src/shared/food.ts";

const none: Limits = { exclude_allergens: [] };
const read = (text: string, old = none) => updateLimits(old, text);

test.each<[string, Partial<Limits>]>([
  ["something spicy under 300 that arrives in 30 minutes, no peanuts", { max_total: 299, max_eta_minutes: 30, exclude_allergens: ["peanut"] }],
  ["at most ₹300", { max_total: 300 }],
  ["no more than 300 rupees please", { max_total: 300 }],
  ["my budget is 1,500", { max_total: 1500 }],
  ["budget 400", { max_total: 400 }],
  ["within 2k for the team", { max_total: 2000 }],
  ["300 se kam mein kuch", { max_total: 299 }],
  ["300 tak", { max_total: 300 }],
  ["under 30 minutes", { max_eta_minutes: 29 }],
  ["within half an hour", { max_eta_minutes: 30 }],
  ["30 min mein chahiye", { max_eta_minutes: 30 }],
  ["bina moongfali ke", { exclude_allergens: ["peanut"] }],
  ["without milk or eggs", { exclude_allergens: ["dairy", "egg"] }],
  ["gluten free and no nuts", { exclude_allergens: ["gluten", "peanut", "tree_nut"] }],
  ["I am allergic to soy", { exclude_allergens: ["soy"] }],
  ["mujhe peanut se allergy hai", { exclude_allergens: ["peanut"] }],
  ["I am lactose intolerant", { exclude_allergens: ["dairy"] }],
  ["my son has a severe nut allergy", { exclude_allergens: ["peanut", "tree_nut"] }],
  ["I'm vegetarian", { diet: "veg" }],
  ["a vegan bowl", { diet: "veg", exclude_allergens: ["dairy", "egg"] }],
  ["light jain lunch", { diet: "jain" }],
])("reads limits from %j", (text, expected) => {
  expect(read(text)).toEqual({ ...none, ...expected });
});

test.each([
  "why does it take 45 minutes?", "10 paneer biryanis", "less than 3 spice", "at most 40 people", "no, egg fried rice",
  "non-vegetarian food", "non veg food", "peanut chaat please", "make it two",
])("does not invent a limit from %j", (text) => {
  expect(read(text)).toEqual(none);
});

test("limits survive later messages and a new number replaces the old one", () => {
  const first = read("under 300, no peanuts, in 30 minutes");
  expect(read("swap it for something less spicy", first)).toEqual(first);
  expect(read("ok you can go up to 500", first)).toEqual({ ...first, max_total: 500 });
  expect(read("no dairy too", first).exclude_allergens).toEqual(["dairy", "peanut"]);
});

test("a stricter diet stays, and an allergy outlives the order", () => {
  const strict = read("vegetarian please", read("jain food without soy under 400"));
  expect(strict.diet).toBe("jain");
  expect(limitsAfterOrder(strict)).toEqual({ exclude_allergens: ["soy"] });
});

const dish: DishFacts = {
  id: "D1", name: "Masala Dosa", restaurant_id: "R1", restaurant: "Cafe", price: 150, veg_type: "veg",
  jain_friendly: false, spice_level: 2, listed_allergens: ["dairy"], rating: 4, eta_minutes: 30,
};

test("dishes and whole carts are checked against the limits", () => {
  expect(whyNotDish(read("under 151 within 30 minutes"), dish)).toBeNull();
  expect(whyNotDish(read("under 150"), dish)).toContain("₹150");
  expect(whyNotDish(read("under 30 minutes"), dish)).toContain("30 minutes");
  expect(whyNotDish(read("no dairy"), dish)).toContain("dairy");
  expect(whyNotDish(read("jain"), dish)).toContain("jain");
  const two = [{ dish, quantity: 1 }, { dish: { ...dish, id: "D2" }, quantity: 1 }];
  expect(() => assertWithinLimits(read("within 300"), two)).not.toThrow();
  expect(() => assertWithinLimits(read("under 300"), two)).toThrow("₹300");
});

test("less spicy is recognised in English and Hinglish", () => {
  expect(wantsLessSpice("swap the paneer for something less spicy")).toBe(true);
  expect(wantsLessSpice("thoda kam teekha")).toBe(true);
  expect(wantsLessSpice("something spicy")).toBe(false);
});
