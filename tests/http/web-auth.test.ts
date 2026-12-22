import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { BASE } from "../helpers.ts";

const send = (method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${BASE}${path}`, {
    method, headers: { "Content-Type": "application/json", Origin: new URL(BASE).origin, ...headers }, body: JSON.stringify(body),
  });
const cookieOf = (reply: Response) => reply.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
const profile = { diet: "jain", allergens: ["nuts"], city: "Pune", budget: 400 };

async function signUp() {
  const login = { email: `test-${randomUUID()}@example.com`, password: randomUUID() };
  const reply = await send("POST", "/api/auth/signup", login);
  expect(reply.status).toBe(200);
  expect(reply.headers.getSetCookie()[0]).toMatch(/HttpOnly; SameSite=Lax/);
  return { login, cookie: cookieOf(reply) };
}

it("signs up, saves a profile, logs out and logs in again", async () => {
  const { login, cookie } = await signUp();
  const saved = await send("PUT", "/api/me", profile, { cookie });
  expect((await saved.json()).profile).toMatchObject({ diet: "jain", allergens: ["peanut", "tree_nut"], budget: 400 });

  expect((await send("POST", "/api/auth/logout", {}, { cookie })).status).toBe(200);
  expect((await fetch(`${BASE}/api/me`, { headers: { cookie } })).status).toBe(401);

  expect((await send("POST", "/api/auth/login", { ...login, password: "wrong-password-123" })).status).toBe(401);
  const again = cookieOf(await send("POST", "/api/auth/login", login));
  const me = await (await fetch(`${BASE}/api/me`, { headers: { cookie: again } })).json();
  expect(me.profile).toMatchObject({ city: "Pune" });
});

it("keeps two simultaneous accounts separate", async () => {
  const [a, b] = await Promise.all([signUp(), signUp()]);
  await send("PUT", "/api/me", profile, { cookie: a.cookie });
  const other = await (await fetch(`${BASE}/api/me`, { headers: { cookie: b.cookie } })).json();
  expect(other.profile).toBeNull();
});

it("blocks writes that come from another website", async () => {
  const { cookie } = await signUp();
  for (const origin of ["https://evil.example", "null"]) {
    expect((await send("PUT", "/api/me", profile, { cookie, Origin: origin })).status).toBe(403);
  }
});

it("needs a login to read a profile", async () => {
  expect((await fetch(`${BASE}/api/me`)).status).toBe(401);
});
