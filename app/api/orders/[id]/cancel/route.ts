import { cancelOrder } from "@/src/commerce/orders.ts";
import { withUser } from "@/src/http.ts";

type Context = { params: Promise<{ id: string }> };
export const POST = withUser(async (user, _request, { params }: Context) => cancelOrder(user.id, (await params).id));
