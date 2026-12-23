// Browser accounts. Amplify Auth owns passwords and sessions; we keep its cookie HTTP-only.
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { AppError } from "../errors.ts";

function backend() {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY are not set");
  return { url, key };
}

const CHECK_MS = 5_000;
const CHECKS = 2;

// "Not logged in" and "the login service did not answer" are different. The library returns no user for both,
// so its error decides. Asking who someone is changes nothing, so it is safe to ask twice.
export async function getWebSubject(request: Request, checkMs = CHECK_MS): Promise<string | null> {
  const { url, key } = backend();
  for (let check = 1; check <= CHECKS; check++) {
    const auth = createServerAuth({ baseUrl: `${url}/auth`, publishableKey: key, cookies: request });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<null>((resolve) => { timer = setTimeout(resolve, checkMs, null); });
    const result = await Promise.race([auth.getUser(), tooLate]).finally(() => clearTimeout(timer));
    if (result?.data.user) return result.data.user.id;
    if (result && (!result.error || result.error.status === 401 || result.error.status === 403)) return null;
    console.error("login check failed:", result?.error?.status ?? "no answer");
  }
  throw new AppError("AUTH_UNAVAILABLE", "We could not check your login right now. Please try again in a moment.");
}

export async function requireWebSubject(request: Request): Promise<string> {
  const subject = await getWebSubject(request);
  if (!subject) throw new AppError("UNAUTHORIZED", "Please log in first.");
  return subject;
}

const SESSION_COOKIE = /^(?:__Host-|__Secure-)?amplifygen3\.session_token$/;

// Copies the session cookie from Amplify Auth's reply onto our own reply.
function copySessionCookie(from: Response, to: Response): boolean {
  let copied = false;
  for (const cookie of from.headers.getSetCookie()) {
    const pair = cookie.split(";", 1)[0]!;
    const split = pair.indexOf("=");
    const name = pair.slice(0, split).trim();
    const value = pair.slice(split + 1);
    if (!SESSION_COOKIE.test(name) || !value) continue; // blank copies only clear old cookies
    const maxAge = /max-age=(\d+)/i.exec(cookie)?.[1] ?? "604800";
    const secure = name.startsWith("__") ? "; Secure" : "";
    to.headers.append("Set-Cookie", `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
    copied = true;
  }
  return copied;
}

export async function passwordAuth(action: "sign-up" | "sign-in", body: { email: string; password: string }) {
  const { url, key } = backend();
  const reply = await fetch(`${url}/auth/${action}/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key },
    body: JSON.stringify(action === "sign-up" ? { ...body, name: body.email.split("@")[0] } : body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!reply.ok) {
    if (reply.status >= 500) throw new Error(`auth service returned ${reply.status}`);
    throw new AppError("AUTH_FAILED", action === "sign-in"
      ? "Email or password is not correct."
      : "Could not create this account. Try another email or a longer password.");
  }
  const response = Response.json({ ok: true });
  if (!copySessionCookie(reply, response)) throw new Error("auth service sent no session cookie");
  return response;
}

export async function signOut(request: Request): Promise<Response> {
  const { url, key } = backend();
  const cookie = request.headers.get("cookie") ?? "";
  const reply = await fetch(`${url}/auth/sign-out`, {
    method: "POST",
    headers: { apikey: key, cookie, origin: new URL(url).origin, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(20_000),
  });
  if (!reply.ok) console.error("sign-out was refused by the auth service:", reply.status);
  const response = Response.json({ ok: reply.ok }, { status: reply.ok ? 200 : 502 });
  for (const part of cookie.split(";")) {
    const name = part.split("=", 1)[0]!.trim();
    if (!SESSION_COOKIE.test(name)) continue;
    const secure = name.startsWith("__") ? "; Secure" : "";
    response.headers.append("Set-Cookie", `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  }
  return response;
}
