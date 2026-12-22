import { signOut } from "@/src/auth/webSession.ts";
import { assertSameOrigin, errorResponse } from "@/src/http.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    return await signOut(request);
  } catch (error) {
    return errorResponse(error);
  }
}
