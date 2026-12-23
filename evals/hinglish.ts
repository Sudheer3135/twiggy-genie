// Hinglish chats with the real app and the real model. The database decides if they worked, not the words.
// Usage: npm run eval:hinglish -- [url]
import { mkdirSync, writeFileSync } from "node:fs";
import { isHinglish } from "../src/backend/agent/consent.ts";
import { newUser, type Profile, type TestUser } from "./client.ts";

const base = process.argv[2] ?? "http://localhost:3000";
const veg: Profile = { diet: "veg", allergens: [], city: "Bengaluru" };
const nonveg: Profile = { diet: "nonveg", allergens: [], city: "Mumbai" };
const quantity = async (user: TestUser) => (await user.cart()).lines.reduce((sum, line) => sum + line.quantity, 0);
type Check = (user: TestUser) => Promise<string | null>;
type Step = { say: string; check: Check };
const wants = (what: string, seen: number, expected: number) => seen === expected ? null : `${what}: ${seen}, expected ${expected}`;
const lines = (expected: number): Check => async (user) => wants("quantity", await quantity(user), expected);
const orders = (expected: number): Check => async (user) => wants("orders", (await user.orders()).length, expected);

const CHATS: { name: string; profile: Profile; steps: Step[] }[] = [
  { name: "do kar do, then haan", profile: veg, steps: [
    { say: "Ek masala dosa mangwa do", check: lines(1) },
    { say: "Do kar do", check: lines(2) },
    { say: "Haan, par quantity badal do", check: async (user) => await orders(0)(user) ?? await lines(2)(user) }, // an edit without a number: ask, change nothing
    { say: "Teen kar do", check: lines(3) },
    { say: "Haan, order kar do", check: orders(1) },
  ] },
  { name: "bina moongfali ke", profile: nonveg, steps: [
    { say: "Bina moongfali ke kuch teekha snack mangwa do", check: async (user) => {
      const cart = await user.cart();
      if (!cart.restaurant) return null; // offering choices is fine; the next step checks them
      const menu = await user.menu(cart.restaurant.id);
      return cart.lines.some((line) => menu.find((dish) => dish.id === line.dish_id)!.listed_allergens.includes("peanut")) ? "peanut in the cart" : null;
    } },
    { say: "Theek hai", check: orders(0) }, // vague, so it is not a yes
  ] },
];

const results = [];
for (const chat of CHATS) {
  const user = await newUser(base, chat.profile);
  for (const { say, check } of chat.steps) {
    const reply = await user.ask(say);
    const shown = reply.events.flatMap((event) => event.type === "suggestions" ? event.items.map((item) => item.dish) : []);
    const problem = await check(user) ?? (shown.some((dish) => chat.name.includes("moongfali") && dish.listed_allergens.includes("peanut")) ? "peanut was suggested" : null)
      ?? (isHinglish(reply.text) ? null : "the reply is not in Hinglish");
    const result = reply.error ? "ERROR" : problem ? "FAIL" : "PASS";
    console.log(`${result.padEnd(5)} ${say}${reply.error ? ` (${reply.error})` : problem ? `: ${problem}` : ""}\n        ${reply.text}`);
    results.push({ chat: chat.name, say, result, problem, error: reply.error ?? null, genie: reply.text, ms: reply.ms });
  }
}
mkdirSync("evals/results", { recursive: true });
writeFileSync("evals/results/hinglish.json", `${JSON.stringify({ at: new Date().toISOString(), base, results }, null, 1)}\n`);
console.log(`\n${results.filter((one) => one.result === "PASS").length} of ${results.length} passed`);
process.exitCode = results.some((one) => one.result === "FAIL") ? 1 : 0;
