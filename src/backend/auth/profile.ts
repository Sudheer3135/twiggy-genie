// Validates profile input and stores it. Used by the evaluator endpoint and by web accounts.
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { CITIES, CITY_POINTS } from "../catalog/geo.ts";
import { getDb } from "../db/client.ts";
import { users } from "../db/schema.ts";
import { normalizeAllergens } from "../policy/policy.ts";
import type { User } from "./tokens.ts";
import { DIETS } from "../../shared/food.ts";

export const profileInput = z.object({
  diet: z.enum(DIETS),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.enum(CITIES),
  budget: z.number().int().positive().max(100_000).nullish(), // rupees; left out means no limit
  address: z.string().trim().max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
}).refine((p) => (p.lat === undefined) === (p.lng === undefined), "Send lat and lng together");
export type ProfileInput = z.infer<typeof profileInput>;

function toRow(input: ProfileInput) {
  const exact = input.lat !== undefined && input.lng !== undefined;
  const point = exact ? { lat: input.lat!, lng: input.lng! } : CITY_POINTS[input.city];
  return {
    diet: input.diet,
    allergens: normalizeAllergens(input.allergens),
    city: input.city,
    budget: input.budget ?? null,
    address: input.address ?? "",
    ...point,
    locationEstimated: !exact,
  };
}

export async function createEvalUser(input: ProfileInput): Promise<User> {
  const [user] = await (await getDb()).insert(users).values({ kind: "eval", ...toRow(input) }).returning();
  return user!;
}

export async function findWebUser(authSubject: string): Promise<User | null> {
  const [user] = await (await getDb()).select().from(users).where(eq(users.authSubject, authSubject));
  return user ?? null;
}

// Raising profile_version makes every open bill stale, because diet or address may have changed.
export async function saveWebProfile(authSubject: string, input: ProfileInput): Promise<User> {
  const row = toRow(input);
  const [user] = await (await getDb()).insert(users).values({ kind: "web", authSubject, ...row })
    .onConflictDoUpdate({
      target: users.authSubject,
      set: { ...row, profileVersion: sql`${users.profileVersion} + 1` },
    }).returning();
  return user!;
}

export const publicProfile = (user: User) => ({
  diet: user.diet, allergens: user.allergens, city: user.city, budget: user.budget,
  address: user.address, location_estimated: user.locationEstimated,
});
