import { orderAgain } from "@/src/backend/commerce/again.ts";
import { withUser } from "@/src/backend/http.ts";

export const GET = withUser(async (user) => orderAgain(user));
