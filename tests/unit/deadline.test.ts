import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { orAbort } from "../../src/backend/agent/deadline.ts";
import { ask } from "../../src/backend/agent/gemini.ts";

// A pretend Gemini that says hello and then goes silent forever.
const silent = http.createServer((request, response) => {
  request.resume();
  response.writeHead(200, { "Content-Type": "text/event-stream" });
  response.write('event: interaction.created\ndata: {"event_type":"interaction.created","interaction":{"id":"x","status":"in_progress"}}\n\n');
});
beforeAll(async () => {
  await new Promise<void>((resolve) => { silent.listen(0, resolve); });
  vi.stubEnv("GOOGLE_GEMINI_BASE_URL", `http://localhost:${(silent.address() as AddressInfo).port}`);
  vi.stubEnv("GEMINI_API_KEY", "test");
});
afterAll(() => { vi.unstubAllEnvs(); silent.closeAllConnections(); silent.close(); });

test("a silent model stream ends at our deadline", async () => {
  const start = performance.now();
  await expect(ask("any", { system: "", steps: [], tools: [], signal: AbortSignal.timeout(400), onText: () => {} }, () => {})).rejects.toThrow();
  expect(performance.now() - start).toBeLessThan(2_000);
});

test("work that never ends is left behind, and finished work is unchanged", async () => {
  await expect(orAbort(AbortSignal.timeout(20), new Promise(() => {}))).rejects.toThrow();
  await expect(orAbort(AbortSignal.timeout(1_000), Promise.resolve(5))).resolves.toBe(5);
});
