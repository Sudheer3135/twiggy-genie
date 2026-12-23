import { cancelOrder } from "@/src/backend/commerce/orders.ts";
import { withUser } from "@/src/backend/http.ts";

type Context = { params: Promise<{ id: string }> };
export const POST = withUser(async (user, _request, { params }: Context) => cancelOrder(user.id, (await params).id));
