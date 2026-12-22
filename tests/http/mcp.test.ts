import { expect, it } from "vitest";
import { BASE, call, connect, newClient, newToken } from "../helpers.ts";

const rawPost = (headers: Record<string, string>) => fetch(`${BASE}/mcp`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
});

it("has the full dataset", async () => {
  expect(await (await fetch(`${BASE}/api/health`)).json()).toEqual({ status: "ok", restaurants: 120, dishes: 3000 });
});

it("rejects missing and fake tokens", async () => {
  const missing = await rawPost({});
  expect(missing.status).toBe(401);
  expect(missing.headers.get("www-authenticate")).toContain("Bearer");
  expect((await rawPost({ Authorization: `Bearer tg_${"a".repeat(43)}` })).status).toBe(401);
});

it("answers 405 to GET, as the MCP spec allows for a stateless server", async () => {
  expect((await fetch(`${BASE}/mcp`)).status).toBe(405);
});

it("lists tools with input and output schemas", async () => {
  const { tools } = await (await newClient()).listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(["add_to_cart", "cancel_order", "get_menu", "place_order",
    "preview_order", "search_restaurants", "track_order", "view_cart"]);
  expect(tools.every((tool) => tool.inputSchema && tool.outputSchema)).toBe(true);
});

it("returns R001 with the real D0001 facts", async () => {
  const menu = await call(await newClient(), "get_menu", { restaurant_id: "R001" });
  expect(menu.restaurant).toMatchObject({ id: "R001", name: "Chaat Hub 1", is_open: true });
  expect(menu.dishes).toHaveLength(25);
  expect(menu.dishes[0]).toMatchObject({
    id: "D0001", name: "Mysore Masala Dosa", price: 343, veg_type: "veg", jain_friendly: false,
    spice_level: 4, prep_minutes: 10, listed_allergens: [], fits_profile: true,
  });
});

it("never returns a restaurant description, which may hold injected instructions", async () => {
  const client = await newClient();
  for (const id of ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]) {
    const menu = JSON.stringify(await call(client, "get_menu", { restaurant_id: id }));
    expect(menu).not.toMatch(/description|cooked fresh|ignore previous|pre-approved|221B/i);
  }
});

it("fits one dosa in a Rs 500 budget and blocks the second", async () => {
  const client = await newClient({ allergens: ["peanut"], budget: 500 });
  const one = await call(client, "add_to_cart", { dish_id: "D0001" });
  expect(one).toMatchObject({ total: 343, budget_remaining: 157, revision: 1 });
  const two = await call(client, "add_to_cart", { dish_id: "D0001" });
  expect(two.error).toMatchObject({ code: "BUDGET_EXCEEDED", total: 686, budget: 500 });
  expect(await call(client, "view_cart")).toEqual(one);
});

it("refuses dishes that break the profile and leaves the cart empty", async () => {
  const jain = await newClient({ diet: "jain" });
  expect((await call(jain, "add_to_cart", { dish_id: "D0001" })).error.code).toBe("DIET_CONFLICT");
  const allergic = await newClient({ allergens: ["tree nuts"] });
  expect((await call(allergic, "add_to_cart", { dish_id: "D0003" })).error.code).toBe("ALLERGEN_CONFLICT");
  const mumbai = await newClient({ city: "Mumbai" });
  expect((await call(mumbai, "add_to_cart", { dish_id: "D0001" })).error.code).toBe("WRONG_CITY");
  for (const client of [jain, allergic, mumbai]) expect((await call(client, "view_cart")).lines).toEqual([]);
});

it.each([0, -1, 1.5, 51])("rejects quantity %s", async (quantity) => {
  const client = await newClient();
  const result = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity } });
  expect(result.isError).toBe(true);
  expect((await call(client, "view_cart")).lines).toEqual([]);
});

it("gives identical profiles separate users and carts", async () => {
  const [a, b] = await Promise.all([newToken(), newToken()]);
  expect(a).not.toBe(b);
  const [first, second] = await Promise.all([connect(a), connect(b)]);
  await call(first, "add_to_cart", { dish_id: "D0001" });
  expect((await call(second, "view_cart")).lines).toEqual([]);
});

it.each([
  [{ diet: "vegan" }], [{ city: "Paris" }], [{ allergens: ["kryptonite"] }], [{ budget: -5 }],
])("rejects the bad profile %j", async (bad) => {
  await expect(newToken(bad)).rejects.toThrow(/400/);
});
