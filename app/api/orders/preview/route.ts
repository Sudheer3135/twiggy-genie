import { previewOrder } from "@/src/backend/commerce/checkout.ts";
import { withUser } from "@/src/backend/http.ts";

export const POST = withUser(async (user) => previewOrder(user.id));
