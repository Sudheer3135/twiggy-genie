// "Why this fits", built only from database facts. Shown on every recommendation.
import type { DishFacts } from "../../shared/food.ts";

type Reader = { avoided: string[]; cap: number | null; cartTotal: number };

export function whyItFits(dish: DishFacts, { avoided, cap, cartTotal }: Reader): string[] {
  const left = cap === null ? null : cap - cartTotal - dish.price;
  return [
    dish.spice_level === 0 ? "Not spicy" : `Spice ${dish.spice_level} of 5`,
    ...(avoided.length ? [`No listed ${[...new Set(avoided)].join(", ").replaceAll("_", " ")}`] : []),
    ...(left !== null && left >= 0 ? [`₹${left} left in your budget`] : []),
    `About ${dish.eta_minutes} minutes`,
  ];
}
