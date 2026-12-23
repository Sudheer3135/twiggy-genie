// Every expected refusal has a stable code that API clients and tests can rely on.
export type ErrorCode =
  | "UNAUTHORIZED" | "AUTH_UNAVAILABLE" | "FORBIDDEN_ORIGIN" | "INVALID_INPUT" | "NOT_FOUND" | "AUTH_FAILED"
  | "DIET_CONFLICT" | "ALLERGEN_CONFLICT" | "BUDGET_EXCEEDED" | "WRONG_CITY"
  | "RESTAURANT_CLOSED" | "RESTAURANT_CONFLICT" | "QUANTITY_LIMIT" | "EMPTY_CART"
  | "CONFIRMATION_INVALID" | "CONFIRMATION_EXPIRED" | "CONFIRMATION_USED" | "STALE_PREVIEW"
  | "SECOND_CONFIRMATION_REQUIRED" | "CANCEL_TOO_LATE" | "PROFILE_REQUIRED" | "RATE_LIMITED"
  | "CHAT_LIMIT" | "CHAT_BUSY" | "MODEL_BUSY";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
