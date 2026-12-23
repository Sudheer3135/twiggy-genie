// Runs the model's tool calls. The model only proposes; the checks here and in the MCP server decide.
import { z } from "zod";
import type { User } from "../auth/tokens.ts";
import { plainName } from "../catalog/names.ts";
import type { CartView } from "../../shared/cart.ts";
import { AppError } from "../errors.ts";
import type { Commerce, ToolResult } from "./commerce.ts";
import { asksToCancelOrder, namesAmount } from "./consent.ts";
import type { ChatEvent } from "../../shared/events.ts";
import { ALLERGENS, type DishFacts } from "../../shared/food.ts";
import { assertWithinLimits, wantsLessSpice, whyNotDish } from "./limits.ts";
import { type ConversationState, remember } from "./state.ts";

export type Turn = {
  user: User;
  message: string;
  state: ConversationState;
  cart: CartView;
  commerce: Commerce;
  emit: (event: ChatEvent) => void;
  found: DishFacts[]; // dishes returned by searches in this turn, best first
  substitutes: Set<string>; // dishes that are not what the user asked for, so they must be offered first
};

const DISHES_FOR_MODEL = 8;
const PAGES = 3;
const refuse = (code: string, message: string): ToolResult => ({ ok: false, error: { code, message } });
const lowest = (...values: (number | undefined)[]) => {
  const known = values.filter((value) => value !== undefined);
  return known.length ? Math.min(...known) : undefined;
};

const count = z.coerce.number().int();
const optional = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? undefined);
const searchArgs = z.object({
  query: optional(z.string().trim().max(100)), cuisine: optional(z.string().trim().max(40)),
  min_spice: optional(count.min(0).max(5)), max_spice: optional(count.min(0).max(5)),
  max_price: optional(count.positive()), max_eta_minutes: optional(count.positive()),
  avoid_allergens: optional(z.array(z.enum(ALLERGENS)).max(7)),
});
const cartArgs = z.object({
  action: z.enum(["add", "set", "remove", "replace"]), dish_id: z.string(),
  quantity: optional(count.min(1).max(50)), old_dish_id: optional(z.string()),
});

// "less spicy" with one dish in the cart has only one meaning: below that dish's spice level.
async function spiceCeiling(turn: Turn): Promise<number | undefined> {
  const [line, ...others] = turn.cart.lines;
  if (!wantsLessSpice(turn.message) || !line || others.length > 0) return undefined;
  const [dish] = await factsFor(turn, [line.dish_id]);
  return Math.max(0, dish!.spice_level - 1);
}

type Filters = Record<string, unknown> & { query?: string; cuisine?: string };
type Found = { ok: true; dishes: DishFacts[]; city: string; ruledOut: Record<string, number> } | Extract<ToolResult, { ok: false }>;

async function findDishes(turn: Turn, filters: Filters): Promise<Found> {
  const groups: DishFacts[][] = [];
  let ruledOut: Record<string, number> = {};
  let city = turn.user.city;
  for (let page = 1; page <= PAGES; page++) {
    const result = await turn.commerce.call("search_restaurants", { ...filters, page });
    if (!result.ok) return result;
    ({ ruled_out: ruledOut, city } = result.data);
    for (const { dishes, ...restaurant } of result.data.restaurants) {
      const facts: DishFacts[] = dishes.map((dish: Omit<DishFacts, "restaurant_id" | "restaurant">) =>
        ({ ...dish, name: plainName(dish.name), restaurant_id: restaurant.id, restaurant: plainName(restaurant.name) }));
      groups.push(facts.filter((dish) => whyNotDish(turn.state.limits, dish) === null));
    }
    if (!result.data.has_more || groups.flat().length >= 3) break;
  }
  // Best dish of every restaurant first, then the second best, so the user sees some variety.
  const dishes = [0, 1, 2, 3, 4].flatMap((rank) => groups.flatMap((group) => group[rank] ?? [])).slice(0, DISHES_FOR_MODEL);
  return { ok: true, dishes, city, ruledOut };
}

const REASONS: Record<string, string> = {
  allergens: "contain a listed allergen of the user", diet: "do not fit the diet", budget: "cost more than the profile budget",
  price: "cost more than the price limit", delivery_time: "take too long to deliver", spice: "have a different spice level",
  closed: "are from closed restaurants", rating: "have a lower rating",
};

function whyNothing(city: string, ruledOut: Record<string, number>, what: string | undefined): string {
  const reasons = Object.entries(ruledOut).sort((a, b) => b[1] - a[1]).map(([reason, amount]) => `${amount} ${REASONS[reason] ?? reason}`);
  return reasons.length === 0 ? `No dish or restaurant called ${what ? `"${what}"` : "that"} was found in ${city}.`
    : `This is sold in ${city}, but nothing fits. Of the matching dishes, ${reasons.join(", ")}.`;
}

async function searchDishes(turn: Turn, input: unknown): Promise<ToolResult> {
  const args = searchArgs.parse(input);
  if (/^(?:pure |only )?(?:jain|veg|vegetarian|non-?veg|gluten[ -]free)(?: food| meal)?$/i.test(args.query ?? "")) args.query = undefined; // a diet, not a food
  const { limits } = turn.state;
  // A second pair of eyes for allergies our word rules may miss. The model can add one, but never remove one.
  limits.exclude_allergens = [...new Set([...limits.exclude_allergens, ...(args.avoid_allergens ?? [])])].sort();
  const filters: Filters = {
    ...(args.query && { query: args.query }), ...(args.cuisine && { cuisine: args.cuisine }), min_spice: args.min_spice,
    max_spice: lowest(args.max_spice, await spiceCeiling(turn)),
    max_price: lowest(args.max_price, limits.max_total),
    max_eta_minutes: lowest(args.max_eta_minutes, limits.max_eta_minutes),
    veg_only: limits.diet === "veg" || limits.diet === "jain",
    exclude_allergens: limits.exclude_allergens, page_size: 10,
  };
  const exact = await findDishes(turn, filters);
  if (!exact.ok) return exact;
  const { city, dishes, ruledOut } = exact;
  turn.found.push(...dishes);
  remember(turn.state, dishes);
  // After "Spice House 7" was not found, a search for just anything returns substitutes, not what the user named.
  if (turn.substitutes.size > 0 && !args.query && !args.cuisine) for (const dish of dishes) turn.substitutes.add(dish.id);
  if (dishes.length > 0) return { ok: true, data: { city, dishes } };

  // Nothing fits, so look for something close with the same limits: "paneer biryani" → "biryani" → "paneer" → anything.
  const words = args.query?.split(/\s+/) ?? [];
  const single = words.length > 1 ? words.filter((word) => /\p{L}{3}/u.test(word)).slice(-3).reverse() : [];
  const { query: _query, cuisine: _cuisine, ...anything } = filters;
  for (const wider of [...single.map((query) => ({ ...anything, query })), ...(args.query || args.cuisine ? [anything] : [])]) {
    const close = await findDishes(turn, wider);
    if (!close.ok || close.dishes.length === 0) continue;
    for (const dish of close.dishes) turn.substitutes.add(dish.id);
    turn.found.push(...close.dishes);
    remember(turn.state, close.dishes);
    return { ok: true, data: { dishes: [], why_nothing: whyNothing(city, ruledOut, args.query ?? args.cuisine), alternatives: close.dishes,
      next: "Tell the user why, then offer up to 3 of these alternatives by name. Do not search again." } };
  }
  return { ok: true, data: { dishes: [], why_nothing: whyNothing(city, ruledOut, args.query ?? args.cuisine), nothing_else_fits: true,
    next: `Tell the user why. No other food in ${city} fits all their limits either, so do not offer other food. Ask if they want to change the price, time or taste. Never suggest changing an allergy or diet.` } };
}

// The model once turned "Spice House 7" into R007, which is another restaurant. So an id must come from a search, the cart or the user.
const knowsRestaurant = ({ state, cart, message }: Turn, id: string) =>
  cart.restaurant?.id === id || state.seen.some((dish) => dish.restaurant_id === id) || message.toUpperCase().split(/\W+/).includes(id);

async function restaurantMenu(turn: Turn, restaurantId: string): Promise<ToolResult> {
  if (!knowsRestaurant(turn, restaurantId)) return refuse("NOT_FOUND", "Never guess a restaurant id. Search with the restaurant's name as the query.");
  const result = await turn.commerce.call("get_menu", { restaurant_id: restaurantId });
  if (!result.ok) return result;
  const { restaurant } = result.data;
  const all: (DishFacts & { fits_profile: boolean; available: boolean })[] = result.data.dishes.map(
    (dish: DishFacts) => ({ ...dish, name: plainName(dish.name), restaurant_id: restaurant.id, restaurant: plainName(restaurant.name) }));
  const dishes = all.filter((dish) => dish.fits_profile && dish.available && whyNotDish(turn.state.limits, dish) === null)
    .map(({ id, name, restaurant_id, restaurant: place, price, veg_type, jain_friendly, spice_level, listed_allergens, rating, eta_minutes }) =>
      ({ id, name, restaurant_id, restaurant: place, price, veg_type, jain_friendly, spice_level, listed_allergens, rating, eta_minutes }));
  remember(turn.state, dishes);
  turn.found.push(...dishes);
  return { ok: true, data: { restaurant: { id: restaurant.id, name: plainName(restaurant.name), is_open: restaurant.is_open }, dishes, hidden_because_they_do_not_fit: all.length - dishes.length } };
}

// Facts for dishes in the cart. A dish added by hand may be unknown to this chat, so its menu is read.
export async function factsFor(turn: Turn, ids: string[]): Promise<DishFacts[]> {
  const find = (id: string) => turn.state.seen.find((dish) => dish.id === id);
  if (ids.some((id) => !find(id)) && turn.cart.restaurant) {
    const result = await turn.commerce.call("get_menu", { restaurant_id: turn.cart.restaurant.id });
    if (result.ok) {
      const { restaurant, dishes } = result.data;
      remember(turn.state, dishes.filter((dish: DishFacts) => ids.includes(dish.id))
        .map((dish: DishFacts) => ({ ...dish, name: plainName(dish.name), restaurant_id: restaurant.id, restaurant: plainName(restaurant.name) })));
    }
  }
  return ids.map((id) => {
    const dish = find(id);
    if (!dish) throw new AppError("NOT_FOUND", "Search for that dish first, then use its id.");
    return dish;
  });
}

// Checks what the cart would become against this chat's limits, before anything is changed.
export async function changeCart(turn: Turn, input: unknown): Promise<ToolResult> {
  const { action, dish_id, quantity, old_dish_id } = cartArgs.parse(input);
  const { state, cart } = turn;
  const amountOf = (id: string | undefined) => cart.lines.find((line) => line.dish_id === id)?.quantity ?? 0;
  if (action === "set" && (!quantity || !namesAmount(turn.message))) return refuse("ASK_FIRST", "The user did not say how many. Ask them.");
  if (action === "replace" && !amountOf(old_dish_id)) return refuse("NOT_FOUND", "old_dish_id must be a dish in the cart.");

  if (turn.substitutes.has(dish_id)) return refuse("ASK_FIRST", "This is not what the user asked for. Offer it and wait for their answer.");

  if (action !== "remove") {
    const next = new Map(cart.lines.map((line) => [line.dish_id, line.quantity]));
    if (action === "replace") next.delete(old_dish_id!);
    next.set(dish_id, action === "set" ? quantity! : amountOf(dish_id) + (quantity ?? (action === "replace" ? amountOf(old_dish_id) : 1)));
    const facts = await factsFor(turn, [...next.keys()]);
    if (action === "replace" && wantsLessSpice(turn.message)) {
      const [old] = await factsFor(turn, [old_dish_id!]);
      if (facts.find((dish) => dish.id === dish_id)!.spice_level >= old!.spice_level) {
        return refuse("CHAT_LIMIT", `The new dish must be less spicy than ${old!.name} (spice ${old!.spice_level} of 5).`);
      }
    }
    const shrinks = action === "set" && quantity! <= amountOf(dish_id);
    if (!shrinks) assertWithinLimits(state.limits, facts.map((dish) => ({ dish, quantity: next.get(dish.id)! })));
  }
  const result = await turn.commerce.call("add_to_cart", {
    action, dish_id, ...(quantity && action !== "remove" && { quantity }), ...(action === "replace" && { replace_dish_id: old_dish_id }),
  });
  if (result.ok) {
    turn.cart = result.data;
    state.lastChanged = action === "remove" ? null : dish_id;
    turn.emit({ type: "cart", cart: turn.cart });
  }
  return result;
}

export async function orderAction(turn: Turn, name: "track_order" | "cancel_order"): Promise<ToolResult> {
  if (name === "cancel_order" && !asksToCancelOrder(turn.message)) return refuse("INVALID_INPUT", "The user did not ask to cancel. Ask them first.");
  if (!turn.state.lastOrderId) return refuse("NOT_FOUND", "There is no order from this chat yet.");
  const result = await turn.commerce.call(name, { order_id: turn.state.lastOrderId });
  if (!result.ok) return result;
  const { status, total, eta_minutes, can_cancel, restaurant, lines } = result.data;
  return { ok: true, data: { status, total, eta_minutes, can_cancel, restaurant: plainName(restaurant.name),
    items: lines.map((line: { name: string; quantity: number }) => `${line.quantity} × ${plainName(line.name)}`), simulated: true } };
}

export async function runTool(turn: Turn, name: string, input: Record<string, unknown>): Promise<ToolResult> {
  try {
    switch (name) {
      case "search_dishes": return await searchDishes(turn, input);
      case "restaurant_menu": return await restaurantMenu(turn, z.string().parse(input.restaurant_id));
      case "change_cart": return await changeCart(turn, input);
      case "track_order": case "cancel_order": return await orderAction(turn, name);
      default: return refuse("NOT_FOUND", "There is no such tool.");
    }
  } catch (error) {
    if (error instanceof AppError) return { ok: false, error: { code: error.code, message: error.message } };
    if (error instanceof z.ZodError) return refuse("INVALID_INPUT", z.prettifyError(error));
    throw error;
  }
}
