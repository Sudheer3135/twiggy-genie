import { credentials } from "@/src/backend/auth/credentials.ts";
import { passwordAuth } from "@/src/backend/auth/webSession.ts";
import { assertSameOrigin } from "@/src/backend/auth/sameOrigin.ts";
import { errorResponse, readJson } from "@/src/backend/http.ts";
import { limitAddress } from "@/src/backend/rateLimit.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    await limitAddress("login", request);
    return await passwordAuth("sign-in", await readJson(request, credentials));
  } catch (error) {
    return errorResponse(error);
  }
}
