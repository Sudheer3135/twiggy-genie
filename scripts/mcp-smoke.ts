// A separate MCP client with no website and no AI key.
// Usage: npm run smoke -- https://your-app-url
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = process.argv[2] ?? "http://localhost:3000";
const timed = async <T>(label: string, work: () => Promise<T>): Promise<T> => {
  const start = performance.now();
  const result = await work();
  console.log(`${label.padEnd(28)} ${Math.round(performance.now() - start)} ms`);
  return result;
};

const { token } = await timed("POST /api/eval/token", async () => {
  const reply = await fetch(`${base}/api/eval/token`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }),
  });
  if (!reply.ok) throw new Error(`HTTP ${reply.status}: ${await reply.text()}`);
  return reply.json() as Promise<{ token: string }>;
});

const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });
await timed("initialize", () => client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
  requestInit: { headers: { Authorization: `Bearer ${token}` } },
})));
const { tools } = await timed("tools/list", () => client.listTools());
console.log(`  ${tools.map((tool) => tool.name).join(", ")}`);

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await timed(name, () => client.callTool({ name, arguments: args }));
  return JSON.parse((result.content as { text: string }[])[0]!.text);
}
function check(label: string, passed: boolean) {
  console.log(`  ${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) process.exitCode = 1;
}

const menu = await call("get_menu", { restaurant_id: "R001" });
check("D0001 costs 343", menu.dishes[0].id === "D0001" && menu.dishes[0].price === 343);
check("one dosa fits the budget", (await call("add_to_cart", { dish_id: "D0001" })).total === 343);
check("a second is blocked at 686", (await call("add_to_cart", { dish_id: "D0001" })).error?.code === "BUDGET_EXCEEDED");
check("the cart still holds one", (await call("view_cart")).total === 343);
const { confirmation_id } = await call("preview_order");
check("the order is placed", (await call("place_order", { confirmation_id })).status === "PLACED");
check("a replay is refused", (await call("place_order", { confirmation_id })).error?.code === "CONFIRMATION_USED");
await client.close();
