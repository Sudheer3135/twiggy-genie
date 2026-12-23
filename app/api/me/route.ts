import { findWebUser, profileInput, publicProfile, saveWebProfile } from "@/src/backend/auth/profile.ts";
import { requireWebSubject } from "@/src/backend/auth/webSession.ts";
import { assertSameOrigin } from "@/src/backend/auth/sameOrigin.ts";
import { errorResponse, readJson } from "@/src/backend/http.ts";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: Request): Promise<Response> {
  try {
    const user = await findWebUser(await requireWebSubject(request));
    return Response.json({ profile: user && publicProfile(user) }, noStore);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const subject = await requireWebSubject(request);
    const user = await saveWebProfile(subject, await readJson(request, profileInput));
    return Response.json({ profile: publicProfile(user) }, noStore);
  } catch (error) {
    return errorResponse(error);
  }
}
