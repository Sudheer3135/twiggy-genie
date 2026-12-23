import { changeCart, viewCart } from "@/src/backend/commerce/cart.ts";
import { cartChange } from "@/src/backend/commerce/inputs.ts";
import { readJson, withUser } from "@/src/backend/http.ts";

export const GET = withUser(async (user) => viewCart(user));
export const POST = withUser(async (user, request) => changeCart(user.id, await readJson(request, cartChange)));
