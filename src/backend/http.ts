// Shared helpers for route handlers: JSON parsing, CSRF check and safe error replies.
import { z } from "zod";
import { requireUser } from "./auth/requireUser.ts";
import type { User } from "./auth/tokens.ts";
import { AppError, type ErrorCode } from "./errors.ts";
import { limitUser } from "./rateLimit.ts";

const STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHORIZED: 401, AUTH_FAILED: 401, FORBIDDEN_ORIGIN: 403, INVALID_INPUT: 400, NOT_FOUND: 404, RATE_LIMITED: 429, MODEL_BUSY: 503, AUTH_UNAVAILABLE: 503,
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

export function validate<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError("INVALID_INPUT", z.prettifyError(parsed.error));
  return parsed.data;
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("INVALID_INPUT", "The body must be valid JSON.");
  }
  return validate(schema, body);
}

const TEXT_FIELDS = new Set(["query", "city", "cuisine"]);

// Query strings are always text, so turn numbers, true/false and comma lists into real values first.
export function parseQuery<T extends z.ZodType>(request: Request, schema: T): z.output<T> {
  const values: Record<string, unknown> = {};
  for (const [key, value] of new URL(request.url).searchParams) {
    if (TEXT_FIELDS.has(key)) values[key] = value;
    else if (key === "exclude_allergens") values[key] = value.split(",").filter(Boolean);
    else if (value === "true" || value === "false") values[key] = value === "true";
    else values[key] = value.trim() === "" ? value : Number(value);
  }
  return validate(schema, values);
}

// Wraps a signed-in REST route: finds the user, limits the rate, and turns errors into safe replies.
export function withUser<C>(work: (user: User, request: Request, context: C) => Promise<object>) {
  return async (request: Request, context: C): Promise<Response> => {
    try {
      const user = await requireUser(request);
      await limitUser(user.id);
      return Response.json(await work(user, request, context), { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
