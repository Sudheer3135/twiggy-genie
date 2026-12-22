import { asc, eq } from "drizzle-orm";
import type { User } from "../auth/tokens.ts";
import { getDb } from "../db/client.ts";
import { dishes, restaurants } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { findConflict } from "../policy/policy.ts";
import { travelMinutes } from "./geo.ts";

// The restaurant description is left out on purpose: it is untrusted text with injected instructions.
export async function getMenu(user: User, restaurantId: string) {
  const db = await getDb();
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!restaurant) throw new AppError("NOT_FOUND", "Restaurant not found.", { restaurant_id: restaurantId });
  const menu = await db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId)).orderBy(asc(dishes.id));
  const travel = travelMinutes(restaurant, user);
  return {
    restaurant: {
      id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine,
      rating: restaurant.rating, open_hours: restaurant.openHours, is_open: restaurant.isOpen,
    },
    location_estimated: user.locationEstimated,
    dishes: menu.map((dish) => {
      const conflict = findConflict(user, dish);
      return {
        id: dish.id, name: dish.name, veg_type: dish.vegType, jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel, listed_allergens: dish.allergens, price: dish.price,
        prep_minutes: dish.prepMinutes, rating: dish.rating,
        eta_minutes: dish.prepMinutes + travel,
        available: restaurant.isOpen,
        fits_profile: conflict === null,
        conflict: conflict?.message ?? null,
      };
    }),
  };
}
