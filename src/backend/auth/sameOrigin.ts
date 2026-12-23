import { AppError } from "../errors.ts";

// Cookies are sent automatically by browsers, so cookie-based writes must come from our own page.
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string | undefined;
  try {
    originHost = origin ? new URL(origin).host : undefined;
  } catch { /* "null" or a broken value: treated as foreign below */ }
  if (!originHost || originHost !== host) {
    throw new AppError("FORBIDDEN_ORIGIN", "This request must come from the Twiggy Genie site.");
  }
}
