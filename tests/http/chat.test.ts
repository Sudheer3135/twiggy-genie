// Approval through /api/chat. These paths need no AI, so they also prove that ordering works when Gemini is down.
import { expect, test } from "vitest";
import type { ChatEvent } from "../../src/shared/events.ts";
import { readEvents } from "../../src/shared/readEvents.ts";
import { BASE, newToken } from "../helpers.ts";

const headers = (token: string) => ({ "Content-Type": "application/json", Authorization: `Bearer ${token}` });
const post = (token: string, body: object) => fetch(`${BASE}/api/chat`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
const setCart = (token: string, body: object) => fetch(`${BASE}/api/cart`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
const orders = async (token: string) => (await (await fetch(`${BASE}/api/orders`, { headers: headers(token) })).json()).orders.length;

async function say(token: string, message: string, more: object = {}) {
  const reply = await post(token, { message, ...more });
  expect(reply.status).toBe(200);
  const events: ChatEvent[] = [];
  for await (const event of readEvents(reply.body!)) events.push(event);
  const one = <T extends ChatEvent["type"]>(type: T) => events.find((event) => event.type === type) as Extract<ChatEvent, { type: T }> | undefined;
  expect(one("error")).toBeUndefined();
  expect(one("done")!.usage.model_calls).toBe(0);
  return { one, conversation_id: one("start")!.conversation_id, confirmation_id: one("bill")?.bill.confirmation_id };
}

test("bill, stale yes, manual edit, then one order", async () => {
  const token = await newToken({ budget: 1000 });
  await setCart(token, { dish_id: "D0001" });
  const { conversation_id, confirmation_id } = await say(token, "place the order");
  const wrong = await say(token, "yes", { conversation_id, approval: { confirmation_id: "cf_other" } });
  expect(await orders(token)).toBe(0);

  await setCart(token, { dish_id: "D0001", action: "set", quantity: 2 });
  const stale = await say(token, "yes", { conversation_id, approval: { confirmation_id: wrong.confirmation_id } });
  expect(stale.one("bill")!.bill.total).toBe(686);
  expect(await orders(token)).toBe(0);
  expect(confirmation_id).not.toBe(stale.confirmation_id);

  const placed = await say(token, "haan order kar do", { conversation_id, approval: { confirmation_id: stale.confirmation_id } });
  expect(placed.one("order")!.total).toBe(686);
  await say(token, "make it two", { conversation_id });
  expect(await orders(token)).toBe(1);
});

test("above ₹2,000 one yes is not enough", async () => {
  const token = await newToken();
  await setCart(token, { dish_id: "D0001", quantity: 6 });
  const { conversation_id, confirmation_id } = await say(token, "place order");
  const first = await say(token, "yes", { conversation_id, approval: { confirmation_id } });
  expect(await orders(token)).toBe(0);
  const { second_confirmation_id } = first.one("second_confirmation")!;
  const second = await say(token, "yes", { conversation_id, approval: { confirmation_id, second_confirmation_id } });
  expect(second.one("order")!.total).toBe(2058);
});

test("a double click on approve creates one order", async () => {
  const token = await newToken();
  await setCart(token, { dish_id: "D0001" });
  const { conversation_id, confirmation_id } = await say(token, "place order");
  const yes = { message: "yes", conversation_id, approval: { confirmation_id } };
  await Promise.all([1, 2, 3, 4].map(async () => (await post(token, yes)).text()));
  expect(await orders(token)).toBe(1);
});

test("a chat belongs to one user and answers one message at a time", async () => {
  const [mine, other] = await Promise.all([newToken(), newToken()]);
  await setCart(mine, { dish_id: "D0001" });
  const { conversation_id } = await say(mine, "make it two");
  expect((await post(other, { message: "yes", conversation_id })).status).toBe(404);
  const replies = await Promise.all(Array.from({ length: 10 }, () => post(mine, { message: "make it two", conversation_id })));
  await Promise.all(replies.map((reply) => reply.text()));
  // Ten, because three can arrive one after another over a long network path.
  expect(replies.filter((reply) => reply.status === 409).length).toBeGreaterThan(0);
});

test("bad requests are refused", async () => {
  const token = await newToken();
  expect((await post("wrong", { message: "hi" })).status).toBe(401);
  expect((await post(token, { message: "" })).status).toBe(400);
  expect((await post(token, { message: "x".repeat(501) })).status).toBe(400);
});
