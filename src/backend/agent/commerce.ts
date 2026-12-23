// Genie's only door to food data and carts: our own public /mcp endpoint, through the official MCP client.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { ChatEvent } from "../../shared/events.ts";

export type ToolError = { code: string; message: string; [detail: string]: unknown };
// biome-ignore lint/suspicious/noExplicitAny: each tool has its own result shape, checked by the server's output schema
export type ToolResult = { ok: true; data: any } | { ok: false; error: ToolError };
export type Commerce = { call(name: string, args?: Record<string, unknown>): Promise<ToolResult>; count(): number };

const READS = new Set(["search_restaurants", "get_menu", "view_cart", "track_order"]);
const TOOL_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUTS_MS = [4_000, 10_000]; // a server that is just starting can miss the first try

// Comes from server settings only. A request header must never decide where the user's token is sent.
export function mcpUrl(): URL {
  const base = process.env.MCP_BASE_URL ?? process.env.AMPLIFY_APP_URL
    ?? (process.env.NODE_ENV === "production" ? undefined : "http://localhost:3000");
  if (!base) throw new Error("MCP_BASE_URL is not set");
  return new URL("/mcp", base);
}

function summarize(name: string, result: ToolResult): string {
  if (!result.ok) return result.error.message;
  const { data } = result;
  switch (name) {
    case "search_restaurants": return `${data.total_restaurants} matching restaurants in ${data.city}`;
    case "get_menu": return `${data.dishes.length} dishes at ${data.restaurant.name}`;
    case "preview_order": return `Bill ready: ₹${data.bill.total}`;
    case "place_order": return `Order placed: ₹${data.total}`;
    case "track_order": case "cancel_order": return `Order is ${String(data.status).toLowerCase().replaceAll("_", " ")}`;
    default: return data.lines.length === 0 ? "Cart is empty" : `Cart total ₹${data.total}`;
  }
}

async function connect(token: string, signal: AbortSignal): Promise<Client> {
  let problem: unknown;
  for (const timeout of CONNECT_TIMEOUTS_MS) {
    const client = new Client({ name: "twiggy-genie-chat", version: "0.1.0" });
    try {
      await client.connect(new StreamableHTTPClientTransport(mcpUrl(), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }), { timeout, signal });
      return client;
    } catch (error) {
      problem = error;
      await client.close().catch(() => {});
      if (signal.aborted) break;
    }
  }
  throw problem;
}

export async function connectCommerce(token: string, emit: (event: ChatEvent) => void, signal: AbortSignal) {
  const client = await connect(token, signal);
  let calls = 0;

  async function once(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const reply = await client.callTool({ name, arguments: args }, undefined, { timeout: TOOL_TIMEOUT_MS, signal });
    const text = (reply.content as { text?: string }[])[0]?.text ?? "";
    if (!reply.isError) return { ok: true, data: reply.structuredContent };
    try {
      return { ok: false, error: JSON.parse(text).error };
    } catch {
      return { ok: false, error: { code: "INVALID_INPUT", message: "The tool did not accept that input." } };
    }
  }

  const commerce: Commerce = {
    count: () => calls,
    async call(name, args = {}) {
      const id = ++calls;
      const start = performance.now();
      emit({ type: "tool", id, name, status: "running" });
      const end = (status: "ok" | "refused" | "failed", summary: string) =>
        emit({ type: "tool", id, name, status, ms: Math.round(performance.now() - start), summary });
      try {
        // Only reads are tried twice. Repeating a write could change the cart or order two times.
        const result = await once(name, args).catch((error) => {
          if (!READS.has(name) || signal.aborted) throw error;
          return once(name, args);
        });
        end(result.ok ? "ok" : "refused", summarize(name, result));
        return result;
      } catch (error) {
        end("failed", "No answer from the food service");
        throw error;
      }
    },
  };
  return { commerce, close: () => client.close() };
}
