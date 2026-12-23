import { describe, expect, it } from "vitest";
import { findConflict, normalizeAllergens, type DishFacts, type Restrictions } from "../../src/backend/policy/policy.ts";

const dish = (over: Partial<DishFacts> = {}): DishFacts =>
  ({ id: "D1", name: "Plain Rice", vegType: "veg", jainFriendly: true, allergens: [], ...over });
const person = (diet: Restrictions["diet"], allergens: Restrictions["allergens"] = []) => ({ diet, allergens });
const code = (p: Restrictions, d: DishFacts) => findConflict(p, d)?.code ?? "OK";

describe("diet rules", () => {
  it.each([
    ["veg", "veg", true, "OK"], ["veg", "egg", false, "DIET_CONFLICT"], ["veg", "nonveg", false, "DIET_CONFLICT"],
    ["jain", "veg", true, "OK"], ["jain", "veg", false, "DIET_CONFLICT"],
    ["eggetarian", "egg", false, "OK"], ["eggetarian", "nonveg", false, "DIET_CONFLICT"],
    ["nonveg", "nonveg", false, "OK"],
  ] as const)("%s person, %s dish, jain=%s gives %s", (diet, vegType, jainFriendly, expected) => {
    expect(code(person(diet), dish({ vegType, jainFriendly }))).toBe(expected);
  });
});

describe("allergy rules", () => {
  it("blocks a listed allergen", () => {
    expect(code(person("nonveg", ["soy"]), dish({ allergens: ["soy", "gluten"] }))).toBe("ALLERGEN_CONFLICT");
  });
  it("blocks an egg dish even when egg is missing from its list", () => {
    expect(code(person("nonveg", ["egg"]), dish({ vegType: "egg" }))).toBe("ALLERGEN_CONFLICT");
  });
  it("blocks prawn for a shellfish allergy even when the list is empty", () => {
    expect(code(person("nonveg", ["shellfish"]), dish({ name: "Prawn Curry", vegType: "nonveg" }))).toBe("ALLERGEN_CONFLICT");
  });
  it("does not mistake eggplant for egg", () => {
    expect(code(person("veg", ["egg"]), dish({ name: "Eggplant Roast" }))).toBe("OK");
  });
});

describe("allergen words", () => {
  it("understands aliases, spacing and Hinglish", () => {
    expect(normalizeAllergens(["Tree Nuts", "moongfali", "MILK"])).toEqual(["dairy", "peanut", "tree_nut"]);
  });
  it("blocks both nut groups for the unclear word nuts", () => {
    expect(normalizeAllergens(["nuts"])).toEqual(["peanut", "tree_nut"]);
  });
  it.each(["kryptonite", "constructor"])("refuses the unknown word %s instead of ignoring it", (word) => {
    expect(() => normalizeAllergens([word])).toThrow(/Unknown allergen/);
  });
});
