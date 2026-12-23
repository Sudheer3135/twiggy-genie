import { and, asc, eq, sql } from "drizzle-orm";
import type { User } from "../auth/tokens.ts";
import { etaMinutes, travelMinutes } from "../catalog/geo.ts";
import { getDb, type Tx } from "../db/client.ts";
import { cartLines, carts, dishes, restaurants, users } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { assertAllowed } from "../policy/policy.ts";
import { MAX_QUANTITY, type CartChange } from "./inputs.ts";
import type { CartLine, CartView } from "../../shared/cart.ts";

// Locks this user's cart row until the transaction ends, so two requests cannot interleave.
// The profile is read again here: the copy from login time may already be old.
export async function lockCart(tx: Tx, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing();
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("share");
  if (!cart || !user) throw new AppError("NOT_FOUND", "Account not found.");
  return { cart, user };
}

export async function loadCart(tx: Tx, user: User) {
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, user.id));
  const rows = await tx.select({ quantity: cartLines.quantity, dish: dishes, restaurant: restaurants })
    .from(cartLines)
    .innerJoin(dishes, eq(dishes.id, cartLines.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(cartLines.userId, user.id)).orderBy(asc(dishes.id));
  const lines: CartLine[] = rows.map(({ dish, quantity }) => ({
    dish_id: dish.id, name: dish.name, quantity, unit_price: dish.price, line_total: dish.price * quantity,
  }));
  const total = lines.reduce((sum, line) => sum + line.line_total, 0); // no fees or taxes are added
  const restaurant = rows[0]?.restaurant ?? null;
  const view: CartView = {
    revision: cart?.revision ?? 0,
    restaurant: restaurant && { id: restaurant.id, name: restaurant.name },
    lines,
    total,
    eta_minutes: restaurant && etaMinutes(rows.map((row) => row.dish.prepMinutes), travelMinutes(restaurant, user)),
    budget: user.budget,
    budget_remaining: user.budget === null ? null : user.budget - total,
  };
  return { view, rows };
}

// Every rule an order must pass. Runs after each cart change, at preview and again at checkout.
export function assertCartAllowed(user: User, { view, rows }: Awaited<ReturnType<typeof loadCart>>): void {
  for (const { dish, restaurant } of rows) {
    if (!restaurant.isOpen) throw new AppError("RESTAURANT_CLOSED", `${restaurant.name} is closed.`, { restaurant_id: restaurant.id });
    if (restaurant.city !== user.city) {
      throw new AppError("WRONG_CITY", `${restaurant.name} is in ${restaurant.city}, but you are in ${user.city}.`);
    }
    assertAllowed(user, dish);
  }
  if (user.budget !== null && view.total > user.budget) {
    throw new AppError("BUDGET_EXCEEDED", `The total would be ₹${view.total}, above your ₹${user.budget} budget.`,
      { total: view.total, budget: user.budget });
  }
}

export async function viewCart(user: User): Promise<CartView> {
  return (await getDb()).transaction(async (tx) => (await loadCart(tx, user)).view);
}

// Adds, sets, removes or swaps one line. Any refusal throws, which rolls back and leaves the cart untouched.
export async function changeCart(userId: string, change: CartChange): Promise<CartView> {
  const { action, dish_id: dishId, replace_dish_id: oldId } = change;
  return (await getDb()).transaction(async (tx) => {
    const { user } = await lockCart(tx, userId);
    const before = (await loadCart(tx, user)).view;
    const lineOf = (id: string) => before.lines.find((line) => line.dish_id === id)?.quantity ?? 0;
    const lineIs = (id: string) => and(eq(cartLines.userId, userId), eq(cartLines.dishId, id));

    const mustExist = action === "replace" ? oldId! : action === "add" ? null : dishId;
    if (mustExist && lineOf(mustExist) === 0) {
      throw new AppError("NOT_FOUND", "That dish is not in your cart.", { dish_id: mustExist });
    }

    let restaurantId: string | null = before.restaurant?.id ?? null;
    if (action === "remove") {
      await tx.delete(cartLines).where(lineIs(dishId));
      if (before.lines.length === 1) restaurantId = null;
    } else {
      const [dish] = await tx.select().from(dishes).where(eq(dishes.id, dishId));
      if (!dish) throw new AppError("NOT_FOUND", "Dish not found.", { dish_id: dishId });
      // Swapping the only line may move to another restaurant. Otherwise one cart means one restaurant.
      const swapsOnlyLine = action === "replace" && before.lines.length === 1;
      if (before.restaurant && before.restaurant.id !== dish.restaurantId && !swapsOnlyLine) {
        throw new AppError("RESTAURANT_CONFLICT",
          `Your cart already has items from ${before.restaurant.name}. One order can use one restaurant.`);
      }
      restaurantId = dish.restaurantId;
      const quantity = action === "set" ? change.quantity!
        : action === "add" ? lineOf(dishId) + (change.quantity ?? 1)
        : lineOf(dishId) + (change.quantity ?? lineOf(oldId!));
      if (quantity > MAX_QUANTITY) throw new AppError("QUANTITY_LIMIT", `At most ${MAX_QUANTITY} of one dish per order.`);
      if (action === "replace") await tx.delete(cartLines).where(lineIs(oldId!));
      await tx.insert(cartLines).values({ userId, dishId, quantity })
        .onConflictDoUpdate({ target: [cartLines.userId, cartLines.dishId], set: { quantity } });
    }
    await tx.update(carts).set({ restaurantId, revision: sql`${carts.revision} + 1` }).where(eq(carts.userId, userId));

    const after = await loadCart(tx, user);
    // Taking food out is always allowed, even if the cart is over a budget that was lowered later.
    // Preview and checkout still run every rule.
    const onlyShrinks = action === "remove" || (action === "set" && change.quantity! <= lineOf(dishId));
    if (!onlyShrinks) assertCartAllowed(user, after);
    return after.view;
  });
}
