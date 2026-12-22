import { getMenu } from "@/src/catalog/catalog.ts";
import { withUser } from "@/src/http.ts";

type Context = { params: Promise<{ id: string }> };
export const GET = withUser(async (user, _request, { params }: Context) => getMenu(user, (await params).id));
