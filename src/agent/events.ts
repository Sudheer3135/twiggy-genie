// What /api/chat streams to the browser. Shared by the server and the page.
import type { CartView } from "../commerce/types.ts";
import type { DishFacts } from "./limits.ts";

export type Suggestion = { dish: DishFacts; why: string[] };
export type Bill = CartView & {
  confirmation_id: string;
  expires_at: string;
  safety_note: string;
};
export type Usage = { input_tokens: number; output_tokens: number; model_calls: number; models: string[] };

export type ChatEvent =
  | { type: "start"; conversation_id: string }
  | { type: "tool"; id: number; name: string; status: "running" | "ok" | "refused" | "failed"; ms?: number; summary?: string }
  | { type: "text"; text: string }
  | { type: "cart"; cart: CartView }
  | { type: "suggestions"; items: Suggestion[] }
  | { type: "bill"; bill: Bill }
  | { type: "second_confirmation"; confirmation_id: string; second_confirmation_id: string; total: number }
  | { type: "order"; order_id: string; total: number; eta_minutes: number }
  | { type: "error"; code: string; message: string }
  | { type: "done"; ms: number; tool_calls: number; usage: Usage };
