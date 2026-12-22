import { searchRestaurants } from "@/src/catalog/search.ts";
import { searchInput } from "@/src/commerce/inputs.ts";
import { parseQuery, withUser } from "@/src/http.ts";

export const GET = withUser(async (user, request) => searchRestaurants(user, parseQuery(request, searchInput)));
