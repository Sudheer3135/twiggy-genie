// Thin MCP adapter: it validates input, calls the commerce services and formats the answer.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { User } from "../auth/tokens.ts";
import { getMenu } from "../catalog/catalog.ts";
import { addToCart, MAX_QUANTITY, viewCart } from "../commerce/cart.ts";
import { placeOrder, previewOrder } from "../commerce/checkout.ts";
import { AppError } from "../errors.ts";

const restaurantId = z.string().regex(/^R\d{3}$/).describe("Restaurant id, for example R001");
const dishId = z.string().regex(/^D\d{4}$/).describe("Dish id, for example D0001");

const cartOutput = {
  revision: z.number().int(),
  restaurant: z.object({ id: z.string(), name: z.string() }).nullable(),
  lines: z.array(z.object({
    dish_id: z.string(), name: z.string(), quantity: z.number().int(),
    unit_price: z.number().int(), line_total: z.number().int(),
  })),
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

  server.registerTool("get_menu", {
    title: "Get menu",
    description: "List a restaurant's dishes with price, listed allergens, ETA and whether each fits this user's profile.",
    inputSchema: { restaurant_id: restaurantId },
    outputSchema: menuOutput,
    annotations: { readOnlyHint: true },
  }, ({ restaurant_id }) => reply(() => getMenu(user, restaurant_id)));

  server.registerTool("add_to_cart", {
    title: "Add to cart",
    description: "Add a dish to the cart. Refused, with no change, if it breaks the diet, allergy, budget, city or open-hours rules.",
    inputSchema: { dish_id: dishId, quantity: z.number().int().min(1).max(MAX_QUANTITY).default(1) },
    outputSchema: cartOutput,
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, ({ dish_id, quantity }) => reply(() => addToCart(user.id, dish_id, quantity)));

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
    inputSchema: {
      confirmation_id: z.string().min(1).max(100).describe("From preview_order"),
      second_confirmation_id: z.string().min(1).max(100).optional().describe("Only for orders above ₹2,000"),
    },
    outputSchema: { order_id: z.string(), status: z.literal("PLACED"), total: z.number().int(), eta_minutes: z.number().int() },
    annotations: { readOnlyHint: false, destructiveHint: true },
  }, ({ confirmation_id, second_confirmation_id }) =>
    reply(() => placeOrder(user.id, confirmation_id, second_confirmation_id)));

  return server;
}
