import { searchRestaurants } from "@/src/backend/catalog/search.ts";
import { searchInput } from "@/src/backend/commerce/inputs.ts";
import { parseQuery, withUser } from "@/src/backend/http.ts";

export const GET = withUser(async (user, request) => searchRestaurants(user, parseQuery(request, searchInput)));
