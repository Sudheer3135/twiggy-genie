// Shared helpers for route handlers: JSON parsing, CSRF check and safe error replies.
import { z } from "zod";
import { AppError, type ErrorCode } from "./errors.ts";

const STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHORIZED: 401, AUTH_FAILED: 401, FORBIDDEN_ORIGIN: 403, INVALID_INPUT: 400, NOT_FOUND: 404,
};

export function errorResponse(error: unknown): Response {
  const headers = { "Cache-Control": "no-store" };
  if (error instanceof AppError) {
    return Response.json({ error: { code: error.code, message: error.message, ...error.details } },
      { status: STATUS[error.code] ?? 409, headers });
  }
  // Drizzle puts query parameters in error.message, so log only the cause.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : undefined;
  console.error("unexpected error:", error instanceof Error ? error.name : "unknown", cause ?? "");
  return Response.json({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } },
    { status: 500, headers });
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("INVALID_INPUT", "The body must be valid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AppError("INVALID_INPUT", z.prettifyError(parsed.error));
  return parsed.data;
}

// Cookies are sent automatically by browsers, so cookie-based writes must come from our own page.
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string | undefined;
  try {
    originHost = origin ? new URL(origin).host : undefined;
  } catch { /* "null" or a broken value: treated as foreign below */ }
  if (!originHost || originHost !== host) throw new AppError("FORBIDDEN_ORIGIN", "This request must come from the Twiggy Genie site.");
}
