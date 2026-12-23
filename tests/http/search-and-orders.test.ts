import { expect, it } from "vitest";
import { BASE, call, type Json, newClient, newToken } from "../helpers.ts";

it("finds only dishes that fit the profile and every filter", async () => {
  const client = await newClient({ allergens: ["peanut"], budget: 500 });
  const found = await call(client, "search_restaurants", { min_spice: 3, max_price: 300, max_eta_minutes: 45, page_size: 20 });
  const dishes = found.restaurants.flatMap((restaurant: Json) => restaurant.dishes);
  expect(dishes.length).toBeGreaterThan(0);
  for (const dish of dishes) {
    expect(dish.veg_type).toBe("veg");
    expect(dish.listed_allergens).not.toContain("peanut");
    expect(dish.spice_level).toBeGreaterThanOrEqual(3);
    expect(dish.price).toBeLessThanOrEqual(300);
    expect(dish.eta_minutes).toBeLessThanOrEqual(45);
  }
  expect(found.restaurants.every((restaurant: Json) => restaurant.is_open)).toBe(true);
  expect(JSON.stringify(found)).not.toMatch(/description|cooked fresh|pre-approved/i);
});

it("suggests only dishes the cart will accept, for every city and diet", async () => {
  await Promise.all(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map(async (city, index) => {
    const diet = ["veg", "jain", "eggetarian", "nonveg"][index % 4];
    const client = await newClient({ city, diet, allergens: ["dairy"], budget: 600 });
    const { restaurants } = await call(client, "search_restaurants", { page_size: 1 });
    const cart = await call(client, "add_to_cart", { dish_id: restaurants[0].dishes[0].id });
    expect(cart.error, `${city} ${diet}`).toBeUndefined();
  }));
});

it("pages without repeats and says why nothing matched", async () => {
  const client = await newClient();
  const [one, two] = await Promise.all([1, 2].map((page) => call(client, "search_restaurants", { page, page_size: 3 })));
  const ids = [...one.restaurants, ...two.restaurants].map((restaurant: Json) => restaurant.id);
  expect(new Set(ids).size).toBe(6);
  const none = await call(await newClient({ city: "Chennai" }), "search_restaurants", { query: "prawn curry" });
  expect(none).toMatchObject({ total_restaurants: 0, restaurants: [] });
  expect(none.ruled_out.diet).toBeGreaterThan(0);
  // Empty ruled_out means it is not sold in this city at all.
  expect(await call(client, "search_restaurants", { query: "Spice House 7" })).toMatchObject({ total_restaurants: 0, ruled_out: {} });
});

async function placeOne(client: Awaited<ReturnType<typeof newClient>>) {
  await call(client, "add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await call(client, "preview_order");
  return (await call(client, "place_order", { confirmation_id })).order_id as string;
}

it("tracks and cancels an order, and hides it from other users", async () => {
  const [client, stranger] = await Promise.all([newClient(), newClient()]);
  const order_id = await placeOne(client);
  expect(await call(client, "track_order", { order_id })).toMatchObject({ status: "PLACED", total: 343, can_cancel: true, simulated: true });
  expect((await call(stranger, "track_order", { order_id })).error.code).toBe("NOT_FOUND");
  expect((await call(stranger, "cancel_order", { order_id })).error.code).toBe("NOT_FOUND");
  const results = await Promise.all([1, 2, 3].map(() => call(client, "cancel_order", { order_id })));
  expect(results.map((result) => result.status)).toEqual(["CANCELLED", "CANCELLED", "CANCELLED"]);
  expect(new Set(results.map((result) => JSON.stringify(result.timeline))).size).toBe(1);
});

it("gives every one of ten simultaneous cancels the same answer", async () => {
  const client = await newClient();
  await call(client, "add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await call(client, "preview_order");
  const { order_id } = await call(client, "place_order", { confirmation_id });
  const replies = await Promise.all(Array.from({ length: 10 }, () => call(client, "cancel_order", { order_id })));
  expect(new Set(replies.map((reply) => `${reply.status} ${reply.timeline.at(-1).at}`)).size).toBe(1);
  expect(replies[0].status).toBe("CANCELLED");
});

it("offers the same operations over REST", async () => {
  const [mine, theirs] = await Promise.all([newToken({ budget: 500 }), newToken()]);
  const rest = async (method: string, path: string, body?: unknown, token = mine) => {
    const reply = await fetch(`${BASE}/api${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: reply.status, body: await reply.json() };
  };
  const found = await rest("GET", "/restaurants?query=dosa&max_price=400&exclude_allergens=soy,dairy&page_size=2");
  expect(found.status).toBe(200);
  expect(found.body.restaurants).toHaveLength(2);
  expect((await rest("GET", "/restaurants?max_price=cheap")).status).toBe(400);
  expect((await rest("GET", "/restaurants/R001/menu")).body.dishes).toHaveLength(25);

  expect((await rest("POST", "/cart", { dish_id: "D0001" })).body.total).toBe(343);
  expect(await rest("POST", "/cart", { dish_id: "D0001" })).toMatchObject({ status: 409, body: { error: { code: "BUDGET_EXCEEDED" } } });
  const { confirmation_id } = (await rest("POST", "/orders/preview")).body;
  expect((await rest("POST", "/orders", { confirmation_id }, theirs)).status).toBe(409);
  const { order_id } = (await rest("POST", "/orders", { confirmation_id })).body;
  expect((await rest("GET", "/orders")).body.orders).toMatchObject([{ order_id, status: "PLACED" }]);
  expect((await rest("GET", "/orders", undefined, theirs)).body.orders).toEqual([]);
  expect((await rest("GET", `/orders/${order_id}`, undefined, theirs)).status).toBe(404);
  expect((await rest("POST", `/orders/${order_id}/cancel`)).body.status).toBe("CANCELLED");
  expect((await fetch(`${BASE}/api/cart`)).status).toBe(401);
});
