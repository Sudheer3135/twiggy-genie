import { sql } from "drizzle-orm";
import { getDb } from "@/src/backend/db/client.ts";
import { dishes, restaurants } from "@/src/backend/db/schema.ts";
import { errorResponse } from "@/src/backend/http.ts";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const db = await getDb();
    const [row] = await db.select({
      restaurants: sql<number>`(select count(*)::int from ${restaurants})`,
      dishes: sql<number>`(select count(*)::int from ${dishes})`,
    }).from(sql`(select 1) as one`);
    const ready = row?.restaurants === 120 && row.dishes === 3000;
    return Response.json({ status: ready ? "ok" : "not_seeded", ...row },
      { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
