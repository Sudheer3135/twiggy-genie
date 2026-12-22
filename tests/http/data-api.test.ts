// The browser's publishable key must not reach any business table through Amplify's Data API.
import { expect, it } from "vitest";

const url = process.env.AMPLIFY_BACKEND_URL;
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;

it.skipIf(!url || !key)("hides every business table from the public key", async () => {
  const headers = { apikey: key!, "Content-Type": "application/json" };
  for (const table of ["users", "tokens", "carts", "cart_lines", "confirmations", "orders", "order_lines", "dishes"]) {
    for (const profile of ["public", "commerce"]) {
      const read = await fetch(`${url}/rest/${table}`, { headers: { ...headers, "Accept-Profile": profile } });
      expect(read.status, `read ${profile}.${table}`).toBeGreaterThanOrEqual(400);
      const write = await fetch(`${url}/rest/${table}`,
        { method: "POST", headers: { ...headers, "Content-Profile": profile }, body: "{}" });
      expect(write.status, `write ${profile}.${table}`).toBeGreaterThanOrEqual(400);
    }
  }
});
