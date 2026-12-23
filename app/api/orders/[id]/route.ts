import { trackOrder } from "@/src/backend/commerce/orders.ts";
import { withUser } from "@/src/backend/http.ts";

type Context = { params: Promise<{ id: string }> };
export const GET = withUser(async (user, _request, { params }: Context) => trackOrder(user.id, (await params).id));
