import { lt, sql } from "drizzle-orm";
import { digest } from "./auth/tokens.ts";
import { getDb } from "./db/client.ts";
import { rateLimits } from "./db/schema.ts";
import { AppError } from "./errors.ts";

// Roomy enough for the official test suite, small enough to stop a runaway script.
const PER_MINUTE = { token: 300, login: 60, user: 600, chat: 60 };
const PER_DAY = { chat_day: 200, model_day: 1500 }; // one visitor must not use up the free Gemini quota of the day
type Kind = keyof typeof PER_MINUTE | keyof typeof PER_DAY;
const LIMITS: Record<Kind, number> = { ...PER_MINUTE, ...PER_DAY };

async function hit(kind: Kind, who: string): Promise<void> {
  const db = await getDb();
  const daily = kind in PER_DAY;
  const [row] = await db.insert(rateLimits)
    .values({ key: `${kind}:${who}`, windowStart: daily ? sql`date_trunc('day', now())` : sql`date_trunc('minute', now())`, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if (row!.count === 1) await db.delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - interval '2 days'`));
  if (row!.count > LIMITS[kind]) throw new AppError("RATE_LIMITED", daily
    ? "The daily chat limit is used up. You can still browse, edit the cart and order without chat."
    : "Too many requests. Please wait a minute.");
}

// Amplify's CDN sets this header itself as "address:port", so a caller cannot fake it.
// x-forwarded-for is not usable here: its last entries are CDN servers shared by many visitors.
export function callerAddress(headers: Headers): string {
  return headers.get("cloudfront-viewer-address")?.replace(/:\d+$/, "") ?? "local";
}

export const limitAddress = (kind: "token" | "login", request: Request) => hit(kind, digest(callerAddress(request.headers))); // no raw addresses are stored
export const limitUser = (userId: string) => hit("user", userId);

// Counted by address, because anyone can create many test users.
export async function limitChat(request: Request): Promise<void> {
  const who = digest(callerAddress(request.headers));
  await hit("chat", who);
  await hit("chat_day", who);
  await hit("model_day", "all");
}
