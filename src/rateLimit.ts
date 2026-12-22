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

// Amplify's CDN sets this header itself as "address:port", so a caller cannot fake it.
// x-forwarded-for is not usable here: its last entries are CDN servers shared by many visitors.
export function callerAddress(headers: Headers): string {
  return headers.get("cloudfront-viewer-address")?.replace(/:\d+$/, "") ?? "local";
}

export const limitAddress = (kind: "token" | "login", request: Request) => hit(kind, digest(callerAddress(request.headers))); // no raw addresses are stored
export const limitUser = (userId: string) => hit("user", userId);
