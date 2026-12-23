// What Genie remembers between two messages of the same chat.
import type { Limits } from "./limits.ts";
import type { DishFacts } from "../../shared/food.ts";

export type ConversationState = {
  limits: Limits;
  seen: DishFacts[]; // dishes returned by our own tools; only these can be added
  shown: string[]; // ids recommended in the last answer
  lastChanged: string | null; // dish id of the last cart change
  pending: { confirmation: string; second: string | null } | null; // digests of the ids on the bill shown last
  lastOrderId: string | null;
  hinglish?: boolean; // the language of the user's last clear sentence
  history: { role: "user" | "genie"; text: string }[];
};

export const newState = (): ConversationState => ({
  limits: { exclude_allergens: [] }, seen: [], shown: [], lastChanged: null, pending: null, lastOrderId: null, history: [],
});

const SEEN_KEPT = 60;
const HISTORY_KEPT = 12;

export function remember(state: ConversationState, dishes: DishFacts[]): void {
  const fresh = new Set(dishes.map((dish) => dish.id));
  state.seen = [...state.seen.filter((dish) => !fresh.has(dish.id)), ...dishes].slice(-SEEN_KEPT);
}

export function addHistory(state: ConversationState, role: "user" | "genie", text: string): void {
  if (text.trim()) state.history = [...state.history, { role, text: text.trim().slice(0, 700) }].slice(-HISTORY_KEPT);
}
