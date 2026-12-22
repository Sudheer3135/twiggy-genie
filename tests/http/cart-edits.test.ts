import { expect, it } from "vitest";
import { call, type Json, newClient } from "../helpers.ts";

const add = (args: object) => ["add_to_cart", args as Record<string, unknown>] as const;

it("sets, lowers and removes a line", async () => {
  const client = await newClient();
  await call(client, ...add({ dish_id: "D0001" }));
  expect((await call(client, ...add({ dish_id: "D0001", action: "set", quantity: 3 }))).total).toBe(1029);
  expect((await call(client, ...add({ dish_id: "D0001", action: "set", quantity: 1 }))).total).toBe(343);
  expect(await call(client, ...add({ dish_id: "D0001", action: "remove" }))).toMatchObject({ lines: [], total: 0, restaurant: null });
});

it("swaps in one step and keeps the quantity", async () => {
  const client = await newClient();
  await call(client, ...add({ dish_id: "D0001", quantity: 2 }));
  const cart = await call(client, ...add({ dish_id: "D0003", action: "replace", replace_dish_id: "D0001" }));
  expect(cart.lines).toMatchObject([{ dish_id: "D0003", quantity: 2 }]);
});

it("keeps the original line when a swap is unsafe or over budget", async () => {
  const client = await newClient({ allergens: ["tree_nut"], budget: 700 });
  const before = await call(client, ...add({ dish_id: "D0001", quantity: 2 }));
  const swap = (args: object) => call(client, ...add({ action: "replace", replace_dish_id: "D0001", ...args }));
  expect((await swap({ dish_id: "D0003" })).error.code).toBe("ALLERGEN_CONFLICT");
  expect((await swap({ dish_id: "D0002" })).error.code).toBe("DIET_CONFLICT");
  expect((await swap({ dish_id: "D9999" })).error.code).toBe("NOT_FOUND");
  expect((await call(client, ...add({ dish_id: "D0001", action: "set", quantity: 3 }))).error.code).toBe("BUDGET_EXCEEDED");
  expect(await call(client, "view_cart")).toEqual(before);
});

it("makes an old bill stale even when an edit is undone", async () => {
  const client = await newClient();
  await call(client, ...add({ dish_id: "D0001" }));
  const { confirmation_id } = await call(client, "preview_order");
  await call(client, ...add({ dish_id: "D0001", action: "set", quantity: 2 }));
  await call(client, ...add({ dish_id: "D0001", action: "set", quantity: 1 }));
  expect((await call(client, "place_order", { confirmation_id })).error.code).toBe("STALE_PREVIEW");
});

it("keeps one restaurant per cart, but may swap the only line to another", async () => {
  const client = await newClient();
  const other = (await call(client, "search_restaurants", { page_size: 20 })).restaurants.find((r: Json) => r.id !== "R001");
  const dish_id = other.dishes[0].id;
  await call(client, ...add({ dish_id: "D0001" }));
  expect((await call(client, ...add({ dish_id }))).error.code).toBe("RESTAURANT_CONFLICT");
  const swapped = await call(client, ...add({ dish_id, action: "replace", replace_dish_id: "D0001" }));
  expect(swapped.restaurant.id).toBe(other.id);
});

it.each([
  { action: "set" }, { action: "remove", quantity: 1 }, { action: "replace" },
  { action: "replace", replace_dish_id: "D0001" }, { replace_dish_id: "D0002" },
])("rejects the unclear edit %j", async (args) => {
  expect((await call(await newClient(), ...add({ dish_id: "D0001", ...args }))).error.code).toBe("INVALID_INPUT");
});

it("counts every one of ten simultaneous adds", async () => {
  const client = await newClient();
  await Promise.all(Array.from({ length: 10 }, () => call(client, ...add({ dish_id: "D0001" }))));
  expect(await call(client, "view_cart")).toMatchObject({ revision: 10, lines: [{ quantity: 10 }] });
});
