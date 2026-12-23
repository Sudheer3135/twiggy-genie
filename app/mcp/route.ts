import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireBearerUser, type User } from "@/src/backend/auth/tokens.ts";
import { AppError } from "@/src/backend/errors.ts";
import { errorResponse } from "@/src/backend/http.ts";
import { createMcpServer } from "@/src/backend/mcp/server.ts";
import { limitUser } from "@/src/backend/rateLimit.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Stateless Streamable HTTP: everything that must survive lives in Postgres, not in this process.
export async function POST(request: Request): Promise<Response> {
  let user: User;
  try {
    user = await requireBearerUser(request.headers.get("authorization"));
    await limitUser(user.id);
  } catch (error) {
    const response = errorResponse(error);
    if (error instanceof AppError && error.code === "UNAUTHORIZED") response.headers.set("WWW-Authenticate", 'Bearer realm="twiggy-genie"');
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
