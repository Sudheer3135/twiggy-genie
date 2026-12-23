// "Order again": dishes from this user's own past orders that they could still order right now.
import { and, desc, eq, isNull } from "drizzle-orm";
import type { DishFacts } from "../../shared/food.ts";
import type { User } from "../auth/tokens.ts";
import { travelMinutes } from "../catalog/geo.ts";
import { plainName } from "../catalog/names.ts";
import { whyItFits } from "../catalog/why.ts";
import { getDb } from "../db/client.ts";
import { dishes, orderLines, orders, restaurants } from "../db/schema.ts";
import { findConflict } from "../policy/policy.ts";
import { viewCart } from "./cart.ts";

const SHOWN = 3;

export async function orderAgain(user: User) {
  const db = await getDb();
  const [rows, cart] = await Promise.all([
    db.select({ dish: dishes, restaurant: restaurants }).from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .innerJoin(dishes, eq(dishes.id, orderLines.dishId))
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(and(eq(orders.userId, user.id), isNull(orders.cancelledAt))).orderBy(desc(orders.placedAt)).limit(50),
    viewCart(user),
  ]);
  const newest = new Map(rows.toReversed().map((row) => [row.dish.id, row])); // one row per dish
  // The profile, price and opening state may have changed since that order, so every rule is checked again.
  const items = [...newest.values()].reverse()
    .filter(({ dish, restaurant }) => restaurant.isOpen && restaurant.city === user.city
      && !findConflict(user, dish) && (user.budget === null || dish.price <= user.budget))
    .slice(0, SHOWN)
    .map(({ dish, restaurant }) => {
      const facts: DishFacts = {
        id: dish.id, name: plainName(dish.name), restaurant_id: restaurant.id, restaurant: plainName(restaurant.name), price: dish.price,
        veg_type: dish.vegType, jain_friendly: dish.jainFriendly, spice_level: dish.spiceLevel, listed_allergens: dish.allergens,
        rating: dish.rating, eta_minutes: dish.prepMinutes + travelMinutes(restaurant, user),
      };
      return { dish: facts, why: whyItFits(facts, { avoided: user.allergens, cap: user.budget, cartTotal: cart.total }) };
    });
  return { items };
}
