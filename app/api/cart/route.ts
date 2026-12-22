import { changeCart, viewCart } from "@/src/commerce/cart.ts";
import { cartChange } from "@/src/commerce/inputs.ts";
import { readJson, withUser } from "@/src/http.ts";

export const GET = withUser(async (user) => viewCart(user));
export const POST = withUser(async (user, request) => changeCart(user.id, await readJson(request, cartChange)));
