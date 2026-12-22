import { AppError } from "../errors.ts";
import { findWebUser } from "./profile.ts";
import { assertSameOrigin } from "./sameOrigin.ts";
import { requireBearerUser, type User } from "./tokens.ts";
import { requireWebSubject } from "./webSession.ts";

// REST routes accept a bearer token or the website's login cookie. Both end at one internal user.
export async function requireUser(request: Request): Promise<User> {
  const authorization = request.headers.get("authorization");
  if (authorization !== null) return requireBearerUser(authorization);
  if (request.method !== "GET") assertSameOrigin(request);
  const user = await findWebUser(await requireWebSubject(request));
  if (!user) throw new AppError("PROFILE_REQUIRED", "Save your food profile first.");
  return user;
}
