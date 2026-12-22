import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const BASE = process.env.TWIGGY_URL ?? "http://localhost:3000";

export async function newToken(profile: Record<string, unknown> = {}): Promise<string> {
  const reply = await fetch(`${BASE}/api/eval/token`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "veg", allergens: [], city: "Bengaluru", ...profile }),
  });
  if (!reply.ok) throw new Error(`token request failed: ${reply.status} ${await reply.text()}`);
  return (await reply.json()).token;
}

export async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  }));
  return client;
}

export const newClient = async (profile?: Record<string, unknown>) => connect(await newToken(profile));

// biome-ignore lint/suspicious/noExplicitAny: tests check the shape at run time
export type Json = any;

// Returns the structured result, or { error } when the tool refused.
export async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Json> {
  const result = await client.callTool({ name, arguments: args });
  const text = JSON.parse((result.content as { text: string }[])[0]!.text);
  if (!result.isError && JSON.stringify(text) !== JSON.stringify(result.structuredContent)) {
    throw new Error("text and structuredContent differ");
  }
  return text;
}
