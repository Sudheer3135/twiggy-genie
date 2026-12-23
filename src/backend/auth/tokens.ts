// Random bearer tokens. The caller sees the token once; the database keeps only its digest.
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "../db/client.ts";
import { tokens, users } from "../db/schema.ts";
import { AppError } from "../errors.ts";

export const TOKEN_TTL_HOURS = 72;
export type User = typeof users.$inferSelect;

export const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");
export const newSecret = (prefix: string) => prefix + randomBytes(32).toString("base64url");

export async function issueToken(userId: string, ttlHours = TOKEN_TTL_HOURS): Promise<string> {
  const token = newSecret("tg_");
  const expiresAt = new Date(Date.now() + ttlHours * 3_600_000);
  await (await getDb()).insert(tokens).values({ digest: digest(token), userId, expiresAt });
  return token;
}

export async function requireBearerUser(authorization: string | null): Promise<User> {
  const token = /^Bearer (tg_[\w-]{43})$/i.exec(authorization ?? "")?.[1];
  if (token) {
    const [row] = await (await getDb()).select({ user: users }).from(tokens)
      .innerJoin(users, eq(users.id, tokens.userId))
      .where(and(eq(tokens.digest, digest(token)), isNull(tokens.revokedAt), gt(tokens.expiresAt, new Date())));
    if (row) return row.user;
  }
  throw new AppError("UNAUTHORIZED", "Send a valid token as: Authorization: Bearer <token>");
}
