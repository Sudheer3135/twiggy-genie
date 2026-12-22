import { lt, sql } from "drizzle-orm";
import { digest } from "./auth/tokens.ts";
import { getDb } from "./db/client.ts";
import { rateLimits } from "./db/schema.ts";
import { AppError } from "./errors.ts";

// Per minute. Roomy enough for the official test suite, small enough to stop a runaway script.
const LIMITS = { token: 300, login: 60, user: 600 };

async function hit(kind: keyof typeof LIMITS, who: string): Promise<void> {
  const db = await getDb();
  const [row] = await db.insert(rateLimits)
    .values({ key: `${kind}:${who}`, windowStart: sql`date_trunc('minute', now())`, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if (row!.count === 1) await db.delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - interval '10 minutes'`));
  if (row!.count > LIMITS[kind]) throw new AppError("RATE_LIMITED", "Too many requests. Please wait a minute.");
}

// The last address is the one our own proxy added. Earlier ones can be faked by the caller.
// Only a digest is stored, so the table holds no raw IP addresses.
function callerAddress(request: Request): string {
  return digest(request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local");
}

export const limitAddress = (kind: "token" | "login", request: Request) => hit(kind, callerAddress(request));
export const limitUser = (userId: string) => hit("user", userId);
