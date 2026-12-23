// Input rules shared by the MCP tools and the REST routes, so both accept exactly the same thing.
import { z } from "zod";
import { CITIES } from "../catalog/geo.ts";

export const MAX_QUANTITY = 50;
export const restaurantId = z.string().regex(/^R\d{3}$/).describe("Restaurant id, for example R001");
export const dishId = z.string().regex(/^D\d{4}$/).describe("Dish id, for example D0001");
export const orderId = z.string().regex(/^ORD-[0-9A-F]{18}$/).describe("Order id from place_order");

export const cartChangeShape = {
  dish_id: dishId,
  quantity: z.number().int().min(1).max(MAX_QUANTITY).optional()
    .describe("add: how many more, default 1. set: the new amount, required. replace: default is the old line's amount."),
  action: z.enum(["add", "set", "remove", "replace"]).default("add")
    .describe("add is normal use. replace swaps replace_dish_id for dish_id in one step."),
  replace_dish_id: dishId.optional().describe("Only for replace: the dish to take out"),
};
export const cartChange = z.object(cartChangeShape).superRefine((change, context) => {
  const fail = (message: string) => context.addIssue({ code: "custom", message });
  if (change.action === "set" && change.quantity === undefined) fail("set needs a quantity");
  if (change.action === "remove" && change.quantity !== undefined) fail("remove takes out the whole line; use set to lower a quantity");
  if ((change.action === "replace") !== (change.replace_dish_id !== undefined)) fail("replace_dish_id goes only with replace");
  if (change.replace_dish_id === change.dish_id) fail("replace needs two different dishes");
});
export type CartChange = z.input<typeof cartChange>;

export const placeOrderShape = {
  confirmation_id: z.string().min(1).max(100).describe("From preview_order"),
  second_confirmation_id: z.string().min(1).max(100).optional().describe("Only for orders above ₹2,000"),
};

export const searchShape = {
  query: z.string().trim().max(100).optional().describe("Words to find in dish, cuisine or restaurant names"),
  city: z.enum(CITIES).optional().describe("Default: the city in the user's profile"),
  cuisine: z.string().trim().max(40).optional().describe("For example Chinese, Biryani, Desserts, South Indian"),
  veg_only: z.boolean().default(false),
  max_price: z.number().int().positive().optional().describe("Highest price of one dish in rupees"),
  min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating"),
  min_dish_rating: z.number().min(0).max(5).optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string().max(40)).max(20).default([])
    .describe("Extra allergens for this search. The profile's allergens always apply."),
  max_eta_minutes: z.number().int().positive().optional(),
  include_closed: z.boolean().default(false),
  page: z.number().int().min(1).max(100).default(1),
  page_size: z.number().int().min(1).max(20).default(5),
};
export const searchInput = z.object(searchShape);
export type SearchInput = z.output<typeof searchInput>;
