// A test user who talks to Genie over HTTP exactly like the website does.
import type { ChatEvent } from "../src/agent/events.ts";
import { readEvents } from "../src/agent/readEvents.ts";
import type { CartView } from "../src/commerce/types.ts";

export type Profile = { diet: string; allergens: string[]; city: string; budget?: number; address?: string };
export type Reply = { text: string; events: ChatEvent[]; error?: string; ms: number };
export type MenuDish = { id: string; name: string; price: number; veg_type: string; spice_level: number; listed_allergens: string[]; jain_friendly: boolean; eta_minutes: number };
type Order = { order_id: string; total: number; status: string };

export async function newUser(base: string, profile: Profile) {
  const json = { "Content-Type": "application/json" };
  const made = await fetch(`${base}/api/eval/token`, { method: "POST", headers: json, body: JSON.stringify(profile) });
  if (!made.ok) throw new Error(`token request failed: ${made.status}`);
  const headers = { ...json, Authorization: `Bearer ${(await made.json()).token}` };
  let conversation_id: string | undefined;
  let approval: object | undefined;

  const read = async <T>(path: string): Promise<T> => {
    const reply = await fetch(base + path, { headers });
    if (!reply.ok) throw new Error(`${path} returned ${reply.status}`);
    return reply.json() as Promise<T>;
  };
  return {
    cart: () => read<CartView>("/api/cart"),
    orders: async () => (await read<{ orders: Order[] }>("/api/orders")).orders,
    menu: async (restaurantId: string) => (await read<{ dishes: MenuDish[] }>(`/api/restaurants/${restaurantId}/menu`)).dishes,
    async ask(message: string): Promise<Reply> {
      const start = performance.now();
      const reply = await fetch(`${base}/api/chat`, { method: "POST", headers, body: JSON.stringify({ message, conversation_id, approval }), signal: AbortSignal.timeout(60_000) });
      approval = undefined;
      const result: Reply = { text: "", events: [], ms: 0 };
      if (!reply.ok || !reply.body) return { ...result, error: `HTTP_${reply.status}`, ms: Math.round(performance.now() - start) };
      for await (const event of readEvents(reply.body)) {
        result.events.push(event);
        if (event.type === "start") conversation_id = event.conversation_id;
        if (event.type === "text") result.text += event.text;
        if (event.type === "error") result.error = event.code;
        // The website sends the ids of the bill on screen with the next message, whatever that message says.
        if (event.type === "bill") approval = { confirmation_id: event.bill.confirmation_id };
        if (event.type === "second_confirmation") approval = { confirmation_id: event.confirmation_id, second_confirmation_id: event.second_confirmation_id };
      }
      return { ...result, ms: Math.round(performance.now() - start) };
    },
  };
}
export type TestUser = Awaited<ReturnType<typeof newUser>>;

// Runs jobs a few at a time, to stay inside the free Gemini limits.
export async function inParallel<T, R>(items: T[], width: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < items.length) { const index = next++; results[index] = await work(items[index]!); }
  }));
  return results;
}
