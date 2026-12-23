import { z } from "zod";
import { placeOrder } from "@/src/backend/commerce/checkout.ts";
import { placeOrderShape } from "@/src/backend/commerce/inputs.ts";
import { listOrders } from "@/src/backend/commerce/orders.ts";
import { readJson, withUser } from "@/src/backend/http.ts";

export const GET = withUser(async (user) => ({ orders: await listOrders(user.id) }));
export const POST = withUser(async (user, request) => {
  const body = await readJson(request, z.object(placeOrderShape));
  return placeOrder(user.id, body.confirmation_id, body.second_confirmation_id);
});
