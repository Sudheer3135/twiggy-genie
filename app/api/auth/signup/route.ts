import { credentials } from "@/src/auth/credentials.ts";
import { passwordAuth } from "@/src/auth/webSession.ts";
import { assertSameOrigin, errorResponse, readJson } from "@/src/http.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    return await passwordAuth("sign-up", await readJson(request, credentials));
  } catch (error) {
    return errorResponse(error);
  }
}
