import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createEvalUser, saveWebProfile } from "../../src/backend/auth/profile.ts";
import { changeCart } from "../../src/backend/commerce/cart.ts";
import { placeOrder, previewOrder } from "../../src/backend/commerce/checkout.ts";
import { cancelOrder, trackOrder } from "../../src/backend/commerce/orders.ts";
import { closeDb, getDb } from "../../src/backend/db/client.ts";
import { orders } from "../../src/backend/db/schema.ts";
import { limitUser } from "../../src/backend/rateLimit.ts";

beforeAll(() => {
  const host = new URL(process.env.AMPLIFY_BACKEND_URL ?? "http://missing").hostname;
  if (host !== "localhost") throw new Error("These tests edit rows directly, so they run only on the local backend.");
});
afterAll(closeDb);
const profile = { diet: "veg" as const, allergens: [], city: "Bengaluru" as const };

async function orderPlacedSecondsAgo(seconds: number) {
  const user = await createEvalUser(profile);
  await changeCart(user.id, { action: "add", dish_id: "D0001" });
  const { order_id } = await placeOrder(user.id, (await previewOrder(user.id)).confirmation_id);
  await (await getDb()).update(orders)
    .set({ placedAt: sql`clock_timestamp() - make_interval(secs => ${seconds})` }).where(eq(orders.id, order_id));
  return { userId: user.id, order_id };
}

it("reads progress from saved time and refuses a late cancel", async () => {
  const late = await orderPlacedSecondsAgo(181);
  await expect(trackOrder(late.userId, late.order_id)).resolves.toMatchObject({ status: "OUT_FOR_DELIVERY", can_cancel: false });
  await expect(cancelOrder(late.userId, late.order_id)).rejects.toMatchObject({ code: "CANCEL_TOO_LATE" });
  await expect(trackOrder(late.userId, late.order_id)).resolves.toMatchObject({ status: "OUT_FOR_DELIVERY" });
  const early = await orderPlacedSecondsAgo(170);
  await expect(cancelOrder(early.userId, early.order_id)).resolves.toMatchObject({ status: "CANCELLED" });
});

it("lets a user remove food after lowering the budget, but not check out over it", async () => {
  const subject = `test-${crypto.randomUUID()}`;
  const user = await saveWebProfile(subject, profile);
  await changeCart(user.id, { action: "add", dish_id: "D0001", quantity: 3 });
  await saveWebProfile(subject, { ...profile, budget: 400 });
  await expect(previewOrder(user.id)).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
  await expect(changeCart(user.id, { action: "set", dish_id: "D0001", quantity: 2 })).resolves.toMatchObject({ total: 686 });
  await expect(changeCart(user.id, { action: "set", dish_id: "D0001", quantity: 1 })).resolves.toMatchObject({ total: 343 });
  await expect(previewOrder(user.id)).resolves.toMatchObject({ bill: { total: 343 } });
});

it("stops one user after 600 requests in a minute without blocking another", async () => {
  const user = crypto.randomUUID();
  await (await getDb()).execute(sql`insert into commerce.rate_limits values (${`user:${user}`}, date_trunc('minute', now()), 599)`);
  await limitUser(user);
  await expect(limitUser(user)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  await expect(limitUser(crypto.randomUUID())).resolves.toBeUndefined();
});
