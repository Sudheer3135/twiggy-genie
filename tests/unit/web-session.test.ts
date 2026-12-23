import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getWebSubject } from "../../src/backend/auth/webSession.ts";

// A pretend login service. Each request takes the next answer from the list; the last one repeats.
let server: Server;
let answers: ((reply: ServerResponse) => void)[];
let asked: number;
const status = (code: number, body = "{}") => (reply: ServerResponse) => { reply.writeHead(code, { "content-type": "application/json" }).end(body); };
const silent = () => {};
const loggedIn = status(200, JSON.stringify({ session: { id: "s", userId: "u1", expiresAt: "2099-01-01T00:00:00.000Z", token: "t" }, user: { id: "u1", email: "a@example.com", name: "a" } }));
const check = () => getWebSubject(new Request("http://localhost/api/me", { headers: { cookie: "amplifygen3.session_token=abc.def" } }), 1_000);

beforeEach(async () => {
  asked = 0;
  server = createServer((_, reply) => { answers[Math.min(asked++, answers.length - 1)]!(reply); });
  await new Promise<void>((ready) => server.listen(0, ready));
  vi.stubEnv("AMPLIFY_BACKEND_URL", `http://localhost:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("AMPLIFY_BACKEND_PUBLISHABLE_KEY", "test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { server.closeAllConnections(); server.close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it.each([["no session", status(200, "null")], ["401", status(401)]])("%s means logged out, asked once", async (_, answer) => {
  answers = [answer];
  expect(await check()).toBeNull();
  expect(asked).toBe(1);
});

it.each([["500", status(500)], ["429", status(429)], ["silence", silent]])("%s never looks like logged out", async (_, answer) => {
  answers = [answer];
  await expect(check()).rejects.toMatchObject({ code: "AUTH_UNAVAILABLE" });
});

it.each([["500", status(500)], ["silence", silent]])("one %s is repaired by asking again", async (_, answer) => {
  answers = [answer, loggedIn];
  expect(await check()).toBe("u1");
});
