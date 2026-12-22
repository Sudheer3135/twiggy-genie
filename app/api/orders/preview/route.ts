import { previewOrder } from "@/src/commerce/checkout.ts";
import { withUser } from "@/src/http.ts";

export const POST = withUser(async (user) => previewOrder(user.id));
