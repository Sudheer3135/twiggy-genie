import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireBearerUser } from "@/src/auth/tokens.ts";
import { AppError } from "@/src/errors.ts";
import { errorResponse } from "@/src/http.ts";
import { createMcpServer } from "@/src/mcp/server.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Stateless Streamable HTTP: everything that must survive lives in Postgres, not in this process.
export async function POST(request: Request): Promise<Response> {
  let user;
  try {
    user = await requireBearerUser(request.headers.get("authorization"));
  } catch (error) {
    const response = errorResponse(error);
    if (error instanceof AppError) response.headers.set("WWW-Authenticate", 'Bearer realm="twiggy-genie"');
    return response;
  }
  const server = createMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } finally {
    await server.close();
  }
}

// Without sessions there is no server-to-client stream or session to delete. The MCP spec allows 405 here.
const notAllowed = () => Response.json(
  { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. Use POST." }, id: null },
  { status: 405, headers: { Allow: "POST" } },
);
export { notAllowed as DELETE, notAllowed as GET };
