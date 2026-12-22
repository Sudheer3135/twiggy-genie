import { expect, it } from "vitest";
import { call, connect, newClient, newToken } from "../helpers.ts";

it("places one order and refuses a replay", async () => {
  const client = await newClient({ budget: 500 });
  await call(client, "add_to_cart", { dish_id: "D0001" });
  const preview = await call(client, "preview_order");
  expect(preview).toMatchObject({ bill: { total: 343 }, confirmations_required: 1 });
  const order = await call(client, "place_order", { confirmation_id: preview.confirmation_id });
  expect(order).toMatchObject({ status: "PLACED", total: 343 });
  expect((await call(client, "place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("CONFIRMATION_USED");
  expect((await call(client, "view_cart")).lines).toEqual([]);
});

it("creates exactly one order from ten simultaneous requests", async () => {
  const token = await newToken();
  const clients = await Promise.all(Array.from({ length: 10 }, () => connect(token)));
  await call(clients[0]!, "add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await call(clients[0]!, "preview_order");
  const results = await Promise.all(clients.map((client) => call(client, "place_order", { confirmation_id })));
  expect(results.filter((result) => result.status === "PLACED")).toHaveLength(1);
  expect(results.filter((result) => result.error?.code === "CONFIRMATION_USED")).toHaveLength(9);
});

it("refuses forged, foreign, replaced and outdated confirmations", async () => {
  const [owner, thief] = await Promise.all([newClient(), newClient()]);
  await Promise.all([owner, thief].map((client) => call(client, "add_to_cart", { dish_id: "D0001" })));
  const place = async (client: typeof owner, confirmation_id: string) =>
    (await call(client, "place_order", { confirmation_id })).error?.code;

  expect(await place(owner, "cf_made_up")).toBe("CONFIRMATION_INVALID");
  const first = await call(owner, "preview_order");
  expect(await place(thief, first.confirmation_id)).toBe("CONFIRMATION_INVALID");
  const second = await call(owner, "preview_order");
  expect(await place(owner, first.confirmation_id)).toBe("STALE_PREVIEW");
  await call(owner, "add_to_cart", { dish_id: "D0001" });
  expect(await place(owner, second.confirmation_id)).toBe("STALE_PREVIEW");
});

it("needs a second confirmation above Rs 2,000", async () => {
  const client = await newClient();
  await call(client, "add_to_cart", { dish_id: "D0001", quantity: 6 }); // 6 x 343 = 2058
  const { confirmation_id, confirmations_required } = await call(client, "preview_order");
  expect(confirmations_required).toBe(2);
  const { error } = await call(client, "place_order", { confirmation_id });
  expect(error).toMatchObject({ code: "SECOND_CONFIRMATION_REQUIRED", total: 2058 });
  expect((await call(client, "view_cart")).total).toBe(2058); // nothing was ordered

  const forged = await call(client, "place_order", { confirmation_id, second_confirmation_id: "c2_guess" });
  expect(forged.error.code).toBe("SECOND_CONFIRMATION_REQUIRED");
  const order = await call(client, "place_order",
    { confirmation_id, second_confirmation_id: forged.error.second_confirmation_id });
  expect(order).toMatchObject({ status: "PLACED", total: 2058 });
});

it("refuses to preview an empty cart", async () => {
  expect((await call(await newClient(), "preview_order")).error.code).toBe("EMPTY_CART");
});
