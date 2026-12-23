// The browser's publishable key must not reach any business table through Amplify's Data API.
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

const url = process.env.AMPLIFY_BACKEND_URL;
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
const TABLES = ["users", "tokens", "carts", "cart_lines", "confirmations", "orders", "order_lines", "dishes", "restaurants", "rate_limits", "conversations"];

it.skipIf(!url || !key)("hides every business table from visitors and signed-in users", async () => {
  const base = { apikey: key!, "Content-Type": "application/json" };
  // Proves the key works, so the refusals below are not just a bad key.
  const signup = await fetch(`${url}/auth/sign-up/email`, {
    method: "POST", headers: base,
    body: JSON.stringify({ email: `test-${randomUUID()}@example.com`, password: randomUUID(), name: "Test" }),
  });
  expect(signup.status).toBe(200);
  const cookie = signup.headers.getSetCookie().map((part) => part.split(";")[0]).filter((part) => !part!.endsWith("=")).join("; ");
  const session = await (await fetch(`${url}/auth/token`, { headers: { ...base, cookie } })).json();
  expect(session.token).toBeTruthy();

  const attempts = [base, { ...base, Authorization: `Bearer ${session.token}` }].flatMap((headers) =>
    TABLES.flatMap((table) => ["public", "commerce"].flatMap((schema) => [
      { label: `read ${schema}.${table}`, init: { headers: { ...headers, "Accept-Profile": schema } }, table },
      { label: `write ${schema}.${table}`, init: { method: "POST", body: "{}", headers: { ...headers, "Content-Profile": schema } }, table },
    ])));
  const statuses: string[] = [];
  // A few at a time: all 88 at once made the local login service answer 503.
  for (let start = 0; start < attempts.length; start += 8) {
    statuses.push(...await Promise.all(attempts.slice(start, start + 8).map(async ({ label, init, table }) => {
      const response = await fetch(`${url}/rest/${table}`, init);
      return `${label}: ${response.status} ${(await response.text()).slice(0, 200)}`;
    })));
  }
  expect(statuses).toHaveLength(88);
  // Each must be refused (4xx). A server error (5xx) proves nothing, so it fails too, and the message shows which it was.
  expect(statuses.filter((line) => !/: 4\d\d /.test(line))).toEqual([]);
});
