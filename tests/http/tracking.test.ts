import { expect, test } from "vitest";
import { BASE, call, connect, newToken } from "../helpers.ts";

const get = (token: string, path: string, headers = {}) => fetch(BASE + path, { headers: { Authorization: `Bearer ${token}`, ...headers } });

test("tracking events resume from the last seen status and stay private", async () => {
  const [token, other] = await Promise.all([newToken(), newToken()]);
  const client = await connect(token);
  await call(client, "add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await call(client, "preview_order");
  const { order_id } = await call(client, "place_order", { confirmation_id });
  const events = `/api/orders/${order_id}/events`;

  const first = await get(token, events);
  expect(first.headers.get("content-type")).toContain("text/event-stream");
  expect(await first.text()).toMatch(/^retry: \d+\nid: PLACED\ndata: \{.*"status":"PLACED"/);
  expect(await (await get(token, events, { "Last-Event-ID": "PLACED" })).text()).toMatch(/^retry: \d+\n\n$/); // nothing sent twice
  expect((await get(other, events)).status).toBe(404);
  expect((await fetch(BASE + events)).status).toBe(401);

  expect((await (await get(token, "/api/orders/again")).json()).items[0].dish.id).toBe("D0001");
  expect((await (await get(other, "/api/orders/again")).json()).items).toEqual([]);

  await call(client, "cancel_order", { order_id });
  expect(await (await get(token, events, { "Last-Event-ID": "PLACED" })).text()).toContain("id: CANCELLED");
  expect((await get(token, events, { "Last-Event-ID": "CANCELLED" })).status).toBe(204);
  expect((await (await get(token, "/api/orders/again")).json()).items).toEqual([]);
});
