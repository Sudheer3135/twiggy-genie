import { createEvalUser, profileInput } from "@/src/auth/profile.ts";
import { issueToken } from "@/src/auth/tokens.ts";
import { errorResponse, readJson } from "@/src/http.ts";
import { limitAddress } from "@/src/rateLimit.ts";

export const dynamic = "force-dynamic";

// Public by design for the official tests. Every call makes a brand-new, isolated user.
export async function POST(request: Request): Promise<Response> {
  try {
    await limitAddress("token", request);
    const user = await createEvalUser(await readJson(request, profileInput));
    return Response.json({ token: await issueToken(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
