import { signOut } from "@/src/backend/auth/webSession.ts";
import { assertSameOrigin } from "@/src/backend/auth/sameOrigin.ts";
import { errorResponse } from "@/src/backend/http.ts";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    return await signOut(request);
  } catch (error) {
    return errorResponse(error);
  }
}
