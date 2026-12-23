import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createEvalUser, saveWebProfile } from "../../src/backend/auth/profile.ts";
import { changeCart } from "../../src/backend/commerce/cart.ts";
import { placeOrder, previewOrder } from "../../src/backend/commerce/checkout.ts";
import { closeDb, getDb } from "../../src/backend/db/client.ts";
import { confirmations, dishes, orders, restaurants, tokens } from "../../src/backend/db/schema.ts";
import { issueToken, requireBearerUser } from "../../src/backend/auth/tokens.ts";

beforeAll(() => {
  const host = new URL(process.env.AMPLIFY_BACKEND_URL ?? "http://missing").hostname;
  if (host !== "localhost") throw new Error("These tests change catalogue rows, so they run only on the local backend.");
});
afterAll(closeDb);

const profile = { diet: "veg" as const, allergens: [], city: "Bengaluru" as const };
async function previewed() {
  const user = await createEvalUser(profile);
  await changeCart(user.id, { action: "add", dish_id: "D0001" });
  return { user, id: (await previewOrder(user.id)).confirmation_id };
}
const orderCount = async (userId: string) =>
  (await (await getDb()).select().from(orders).where(eq(orders.userId, userId))).length;

it("refuses when the restaurant closes after the bill", async () => {
  const { user, id } = await previewed();
  const db = await getDb();
  await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
  try {
    await expect(placeOrder(user.id, id)).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });
  } finally {
    await db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001"));
  }
  expect(await orderCount(user.id)).toBe(0);
});

it("refuses when the price changes after the bill", async () => {
  const { user, id } = await previewed();
  const db = await getDb();
  await db.update(dishes).set({ price: 344 }).where(eq(dishes.id, "D0001"));
  try {
    await expect(placeOrder(user.id, id)).rejects.toMatchObject({ code: "STALE_PREVIEW" });
  } finally {
    await db.update(dishes).set({ price: 343 }).where(eq(dishes.id, "D0001"));
  }
  expect(await orderCount(user.id)).toBe(0);
});

it("refuses an expired bill", async () => {
  const { user, id } = await previewed();
  await (await getDb()).update(confirmations).set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(confirmations.userId, user.id));
  await expect(placeOrder(user.id, id)).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED" });
  expect(await orderCount(user.id)).toBe(0);
});

it("refuses when the profile changes after the bill", async () => {
  const subject = `test-${crypto.randomUUID()}`;
  const user = await saveWebProfile(subject, profile);
  await changeCart(user.id, { action: "add", dish_id: "D0001" });
  const { confirmation_id } = await previewOrder(user.id);
  await saveWebProfile(subject, { ...profile, diet: "jain" });
  await expect(placeOrder(user.id, confirmation_id)).rejects.toMatchObject({ code: "STALE_PREVIEW" });
});

it("needs a second yes only above Rs 2,000", async () => {
  const db = await getDb();
  try {
    for (const [price, second] of [[1999, false], [2000, false], [2001, true]] as const) {
      await db.update(dishes).set({ price }).where(eq(dishes.id, "D0001"));
      const { user, id } = await previewed();
      if (second) await expect(placeOrder(user.id, id)).rejects.toMatchObject({ code: "SECOND_CONFIRMATION_REQUIRED" });
      else await expect(placeOrder(user.id, id)).resolves.toMatchObject({ status: "PLACED", total: price });
      expect(await orderCount(user.id)).toBe(second ? 0 : 1);
    }
  } finally {
    await db.update(dishes).set({ price: 343 }).where(eq(dishes.id, "D0001"));
  }
});

it("refuses expired and revoked tokens", async () => {
  const user = await createEvalUser(profile);
  await expect(requireBearerUser(`Bearer ${await issueToken(user.id, -1)}`)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const token = await issueToken(user.id);
  await expect(requireBearerUser(`Bearer ${token}`)).resolves.toMatchObject({ id: user.id });
  await (await getDb()).update(tokens).set({ revokedAt: new Date() }).where(eq(tokens.userId, user.id));
  await expect(requireBearerUser(`Bearer ${token}`)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});
