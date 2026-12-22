import { credentials } from "@/src/auth/credentials.ts";
import { passwordAuth } from "@/src/auth/webSession.ts";
import { assertSameOrigin } from "@/src/auth/sameOrigin.ts";
import { errorResponse, readJson } from "@/src/http.ts";
import { limitAddress } from "@/src/rateLimit.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    await limitAddress("login", request);
    return await passwordAuth("sign-in", await readJson(request, credentials));
  } catch (error) {
    return errorResponse(error);
  }
}
