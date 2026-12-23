import { getMenu } from "@/src/backend/catalog/catalog.ts";
import { withUser } from "@/src/backend/http.ts";

type Context = { params: Promise<{ id: string }> };
export const GET = withUser(async (user, _request, { params }: Context) => getMenu(user, (await params).id));
