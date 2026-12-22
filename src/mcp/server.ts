// Thin MCP adapter: it validates input, calls the commerce services and formats the answer.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { User } from "../auth/tokens.ts";
import { getMenu } from "../catalog/catalog.ts";
import { searchRestaurants } from "../catalog/search.ts";
import { changeCart, viewCart } from "../commerce/cart.ts";
import { placeOrder, previewOrder } from "../commerce/checkout.ts";
import { cartChange, cartChangeShape, orderId, placeOrderShape, restaurantId, searchShape } from "../commerce/inputs.ts";
import { cancelOrder, trackOrder } from "../commerce/orders.ts";
import { AppError } from "../errors.ts";
import { validate } from "../http.ts";

const lines = z.array(z.object({
  dish_id: z.string(), name: z.string(), quantity: z.number().int(),
  unit_price: z.number().int(), line_total: z.number().int(),
}));
const cartOutput = {
  revision: z.number().int(),
  restaurant: z.object({ id: z.string(), name: z.string() }).nullable(),
  lines,
  total: z.number().int().describe("Rupees. No fees are added."),
  eta_minutes: z.number().int().nullable(),
  budget: z.number().int().nullable(),
  budget_remaining: z.number().int().nullable(),
};

const menuOutput = {
  restaurant: z.object({
    id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(),
    rating: z.number(), open_hours: z.string(), is_open: z.boolean(),
  }),
  location_estimated: z.boolean(),
  dishes: z.array(z.object({
    id: z.string(), name: z.string(), veg_type: z.enum(["veg", "egg", "nonveg"]), jain_friendly: z.boolean(),
    spice_level: z.number().int(), listed_allergens: z.array(z.string()), price: z.number().int(),
    prep_minutes: z.number().int(), rating: z.number(), eta_minutes: z.number().int(),
    available: z.boolean(), fits_profile: z.boolean(), conflict: z.string().nullable(),
  })),
};

const searchOutput = {
  city: z.string(), deliverable_to_user: z.boolean(), location_estimated: z.boolean(),
  total_restaurants: z.number().int(), page: z.number().int(), has_more: z.boolean(),
  restaurants: z.array(z.object({
    id: z.string(), name: z.string(), cuisine: z.string(), rating: z.number(), is_open: z.boolean(),
    open_hours: z.string(), matching_dish_count: z.number().int(),
    dishes: z.array(z.object({
      id: z.string(), name: z.string(), price: z.number().int(), veg_type: z.enum(["veg", "egg", "nonveg"]),
      jain_friendly: z.boolean(), spice_level: z.number().int(), listed_allergens: z.array(z.string()),
      rating: z.number(), eta_minutes: z.number().int(),
    })),
  })),
  ruled_out: z.record(z.string(), z.number().int()).describe("Dishes that matched the words but failed a condition, by reason"),
};

const status = z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]);
const orderOutput = {
  order_id: z.string(), restaurant: z.object({ id: z.string(), name: z.string() }), lines,
  total: z.number().int(), eta_minutes: z.number().int(), status,
  timeline: z.array(z.object({ status, at: z.string() })),
  can_cancel: z.boolean(), cancel_until: z.string(), simulated: z.literal(true),
};

async function reply(work: () => Promise<Record<string, unknown>>) {
  try {
    const result = await work();
    return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
  } catch (error) {
    const known = error instanceof AppError;
    if (!known) console.error("tool failed:", error instanceof Error ? error.name : "unknown");
    const body = known
      ? { code: error.code, message: error.message, ...error.details }
      : { code: "INTERNAL", message: "Something went wrong. Please try again." };
    return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: body }) }] };
  }
}

// A new server per request, already tied to the token's user. Tools never accept a user id.
export function createMcpServer(user: User): McpServer {
  const server = new McpServer({ name: "twiggy-genie", version: "0.1.0" });

  server.registerTool("search_restaurants", {
    title: "Search restaurants",
    description: "Find open restaurants with dishes that fit this user's diet, allergies and budget. Every filter must match "
      + "the same dish. If nothing fits, ruled_out says which condition was the problem.",
    inputSchema: searchShape,
    outputSchema: searchOutput,
    annotations: { readOnlyHint: true },
  }, (input) => reply(() => searchRestaurants(user, input)));

  server.registerTool("get_menu", {
    title: "Get menu",
    description: "List a restaurant's dishes with price, listed allergens, ETA and whether each fits this user's profile.",
    inputSchema: { restaurant_id: restaurantId },
    outputSchema: menuOutput,
    annotations: { readOnlyHint: true },
  }, ({ restaurant_id }) => reply(() => getMenu(user, restaurant_id)));

  server.registerTool("add_to_cart", {
    title: "Add to cart",
    description: "Add a dish to the cart. Can also set a quantity, remove a line or swap one dish for another (see action). "
      + "Refused, with no change, if it breaks the diet, allergy, budget, city or open-hours rules.",
    inputSchema: cartChangeShape,
    outputSchema: cartOutput,
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, (input) => reply(() => changeCart(user.id, validate(cartChange, input))));

  server.registerTool("view_cart", {
    title: "View cart",
    description: "Show the current cart, total and ETA.",
    inputSchema: {},
    outputSchema: cartOutput,
    annotations: { readOnlyHint: true },
  }, () => reply(() => viewCart(user)));

  server.registerTool("preview_order", {
    title: "Preview order",
    description: "Create an itemized bill and a confirmation_id valid for 5 minutes. Does not place an order. Replaces any earlier bill.",
    inputSchema: {},
    outputSchema: {
      bill: z.object(cartOutput), confirmation_id: z.string(), expires_at: z.string(),
      confirmations_required: z.number().int(), next_step: z.string(), safety_note: z.string(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, () => reply(() => previewOrder(user.id)));

  server.registerTool("place_order", {
    title: "Place order",
    description: "Place a simulated order after the user approves the previewed bill. No payment is taken. Above ₹2,000 the first call "
      + "returns SECOND_CONFIRMATION_REQUIRED; ask the user again, then call with the same confirmation_id and the second_confirmation_id.",
    inputSchema: placeOrderShape,
    outputSchema: { order_id: z.string(), status: z.literal("PLACED"), total: z.number().int(), eta_minutes: z.number().int() },
    annotations: { readOnlyHint: false, destructiveHint: true },
  }, ({ confirmation_id, second_confirmation_id }) =>
    reply(() => placeOrder(user.id, confirmation_id, second_confirmation_id)));

  server.registerTool("track_order", {
    title: "Track order",
    description: "Show an order's current status and timeline. The delivery is simulated and finishes 5 minutes after placing.",
    inputSchema: { order_id: orderId },
    outputSchema: orderOutput,
    annotations: { readOnlyHint: true },
  }, ({ order_id }) => reply(() => trackOrder(user.id, order_id)));

  server.registerTool("cancel_order", {
    title: "Cancel order",
    description: "Cancel an order. Works for 3 minutes after placing, until it is out for delivery.",
    inputSchema: { order_id: orderId },
    outputSchema: orderOutput,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, ({ order_id }) => reply(() => cancelOrder(user.id, order_id)));

  return server;
}
