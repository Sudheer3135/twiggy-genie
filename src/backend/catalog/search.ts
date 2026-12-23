import { eq } from "drizzle-orm";
import type { User } from "../auth/tokens.ts";
import type { SearchInput } from "../commerce/inputs.ts";
import { getDb } from "../db/client.ts";
import { dishes, restaurants } from "../db/schema.ts";
import { findConflict, normalizeAllergens } from "../policy/policy.ts";
import { CITY_POINTS, travelMinutes, type City } from "./geo.ts";

type Dish = typeof dishes.$inferSelect;
type Restaurant = typeof restaurants.$inferSelect;
export type Row = { dish: Dish; restaurant: Restaurant };
type Person = Pick<User, "diet" | "allergens" | "budget">;
type Match = Row & { eta: number; nameHits: number };

const DISHES_SHOWN = 5;
const wordsOf = (query = "") => query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Every condition is tested on the same dish. Returns the first reason it fails, or null if it fits.
function whyNot(row: Row, eta: number, person: Person, input: SearchInput): string | null {
  const { dish, restaurant } = row;
  const allergens = [...person.allergens, ...normalizeAllergens(input.exclude_allergens)];
  const conflict = findConflict({ diet: person.diet, allergens }, dish);
  if (!restaurant.isOpen && !input.include_closed) return "closed";
  if (conflict) return conflict.code === "DIET_CONFLICT" ? "diet" : "allergens";
  if (input.veg_only && findConflict({ diet: "veg", allergens: [] }, dish)) return "diet";
  if (person.budget !== null && dish.price > person.budget) return "budget";
  if (input.max_price !== undefined && dish.price > input.max_price) return "price";
  if (input.min_rating !== undefined && restaurant.rating < input.min_rating) return "rating";
  if (input.min_dish_rating !== undefined && dish.rating < input.min_dish_rating) return "rating";
  if (input.min_spice !== undefined && dish.spiceLevel < input.min_spice) return "spice";
  if (input.max_spice !== undefined && dish.spiceLevel > input.max_spice) return "spice";
  if (input.max_eta_minutes !== undefined && eta > input.max_eta_minutes) return "delivery_time";
  return null;
}

// Better text match, then higher rating, faster, cheaper. The id settles ties so the order never changes.
const better = (a: Match, b: Match) => b.nameHits - a.nameHits || b.dish.rating - a.dish.rating
  || a.eta - b.eta || a.dish.price - b.dish.price || a.dish.id.localeCompare(b.dish.id);

export function rankDishes(rows: Row[], person: Person, input: SearchInput, travel: (r: Restaurant) => number) {
  const words = wordsOf(input.query);
  const matches: Match[] = [];
  const ruledOut: Record<string, number> = {};
  for (const row of rows) {
    const { dish, restaurant } = row;
    if (input.cuisine && restaurant.cuisine.toLowerCase() !== input.cuisine.toLowerCase()) continue;
    const dishWords = wordsOf(dish.name);
    const allWords = [...dishWords, ...wordsOf(restaurant.cuisine), ...wordsOf(restaurant.name)];
    const hit = (word: string, inside: string[]) => inside.some((other) => other.startsWith(word) || word === `${other}s`);
    if (!words.every((word) => hit(word, allWords))) continue;
    const eta = dish.prepMinutes + travel(restaurant);
    const reason = whyNot(row, eta, person, input);
    if (reason) ruledOut[reason] = (ruledOut[reason] ?? 0) + 1;
    else matches.push({ ...row, eta, nameHits: words.filter((word) => hit(word, dishWords)).length });
  }
  return { matches: matches.sort(better), ruledOut };
}

export async function searchRestaurants(user: User, input: SearchInput) {
  normalizeAllergens(input.exclude_allergens); // refuse unknown words even when no dish is checked
  const city = input.city ?? (user.city as City);
  const deliverable = city === user.city;
  const rows = await (await getDb()).select({ dish: dishes, restaurant: restaurants }).from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId)).where(eq(restaurants.city, city));
  const destination = deliverable ? user : CITY_POINTS[city];
  const { matches, ruledOut } = rankDishes(rows, user, input, (r) => travelMinutes(r, destination));

  const groups = new Map<string, Match[]>(); // keeps best-dish-first order
  for (const match of matches) groups.set(match.restaurant.id, [...(groups.get(match.restaurant.id) ?? []), match]);
  const start = (input.page - 1) * input.page_size;
  return {
    city,
    deliverable_to_user: deliverable,
    location_estimated: deliverable ? user.locationEstimated : true,
    total_restaurants: groups.size,
    page: input.page,
    has_more: groups.size > start + input.page_size,
    restaurants: [...groups.values()].slice(start, start + input.page_size).map((group) => {
      const { restaurant } = group[0]!;
      return {
        id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine, rating: restaurant.rating,
        is_open: restaurant.isOpen, open_hours: restaurant.openHours, matching_dish_count: group.length,
        dishes: group.slice(0, DISHES_SHOWN).map(({ dish, eta }) => ({
          id: dish.id, name: dish.name, price: dish.price, veg_type: dish.vegType, jain_friendly: dish.jainFriendly,
          spice_level: dish.spiceLevel, listed_allergens: dish.allergens, rating: dish.rating, eta_minutes: eta,
        })),
      };
    }),
    // How many dishes matched the words but failed a condition, by the first condition they failed.
    ruled_out: ruledOut,
  };
}
