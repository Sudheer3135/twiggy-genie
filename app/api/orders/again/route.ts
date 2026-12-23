import { orderAgain } from "@/src/commerce/again.ts";
import { withUser } from "@/src/http.ts";

export const GET = withUser(async (user) => orderAgain(user));
