// Answers one user message. Code decides what is allowed; the model only helps to understand language.
import { digest, type User } from "../auth/tokens.ts";
import { plainName } from "../catalog/names.ts";
import { whyItFits } from "../catalog/why.ts";
import { AppError } from "../errors.ts";
import type { Commerce } from "./commerce.ts";
import { asksToOrder, isApproval, isRefusal, isVague, quantityOnly } from "./consent.ts";
import type { Bill, ChatEvent, Suggestion, Usage } from "../../shared/events.ts";
import type { Model } from "./gemini.ts";
import { assertWithinLimits, limitsAfterOrder, updateLimits } from "./limits.ts";
import { buildSteps, SYSTEM, TOOLS } from "./prompt.ts";
import { createSpeaker, type Facts } from "./speaker.ts";
import { addHistory, type ConversationState } from "./state.ts";
import { changeCart, factsFor, runTool, type Turn } from "./tools.ts";
import { chatLanguage, wordsFor } from "./words.ts";
import type { DishFacts } from "../../shared/food.ts";

export type Approval = { confirmation_id: string; second_confirmation_id?: string };
export type TurnInput = {
  user: User; message: string; approval?: Approval; state: ConversationState;
  commerce: Commerce; model: Model; emit: (event: ChatEvent) => void; signal: AbortSignal;
};

const MAX_ROUNDS = 6;
const SUGGESTIONS_SHOWN = 3;
// These only tell the model what to do next. Every other refusal is about the user's cart, and code explains it.
const HINTS_FOR_MODEL = ["ASK_FIRST", "NOT_FOUND", "INVALID_INPUT"];

export async function runTurn(input: TurnInput): Promise<Usage> {
  const { user, message, state, commerce, emit } = input;
  const usage: Usage = { input_tokens: 0, output_tokens: 0, model_calls: 0, models: [] };
  let said = "";
  const say = (text: string) => { said += text; emit({ type: "text", text }); };

  const start = await commerce.call("view_cart"); // the user may have changed the cart by hand
  if (!start.ok) throw new AppError("NOT_FOUND", start.error.message);
  const turn: Turn = { user, message, state, cart: start.data, commerce, emit, found: [], substitutes: new Set() };
  emit({ type: "cart", cart: turn.cart });

  state.limits = updateLimits(state.limits, message);
  state.hinglish = chatLanguage(state.hinglish, message);
  const words = wordsFor(state.hinglish);
  const { pending } = state;
  state.pending = null; // a bill can be approved only by the very next message
  try {
    if (pending && isApproval(message)) await approve(turn, pending, input.approval, say);
    else if (pending && isRefusal(message)) say(words.notPlaced);
    else if (pending && isVague(message)) await showBill(turn, say, words.needClearYes);
    else if (asksToOrder(message) && turn.cart.lines.length > 0) await showBill(turn, say);
    else if (!(await justQuantity(turn, say))) await askModel(turn, input, usage, say);
  } finally {
    addHistory(state, "user", message);
    addHistory(state, "genie", said);
  }
  return usage;
}

// The user said a clear yes right after a bill. The ids prove that this browser tab was showing that same bill.
async function approve(turn: Turn, pending: NonNullable<ConversationState["pending"]>, approval: Approval | undefined, say: (text: string) => void) {
  const words = wordsFor(turn.state.hinglish);
  const second = approval?.second_confirmation_id;
  const sameBill = approval !== undefined && digest(approval.confirmation_id) === pending.confirmation
    && (second ? digest(second) : null) === pending.second;
  if (!sameBill) return showBill(turn, say, words.checkLatest);

  const result = await turn.commerce.call("place_order", approval);
  if (result.ok) {
    const { order_id, total, eta_minutes } = result.data;
    turn.state.lastOrderId = order_id;
    turn.state.limits = limitsAfterOrder(turn.state.limits);
    turn.state.shown = [];
    turn.state.lastChanged = null;
    turn.emit({ type: "order", order_id, total, eta_minutes });
    const after = await turn.commerce.call("view_cart");
    if (after.ok) turn.emit({ type: "cart", cart: after.data });
    return say(words.placed(total, eta_minutes));
  }
  if (result.error.code === "SECOND_CONFIRMATION_REQUIRED") {
    const secondId = String(result.error.second_confirmation_id);
    turn.state.pending = { confirmation: pending.confirmation, second: digest(secondId) };
    turn.emit({ type: "second_confirmation", confirmation_id: approval.confirmation_id, second_confirmation_id: secondId, total: turn.cart.total });
    return say(words.yesAgain(turn.cart.total));
  }
  if (["STALE_PREVIEW", "CONFIRMATION_EXPIRED"].includes(result.error.code)) {
    return showBill(turn, say, words.newBill(result.error.message.replace(/ Preview again\.$/, "")));
  }
  return say(result.error.message);
}

// Creates a fresh bill through MCP. Returns the problem as text when the cart cannot be ordered.
async function showBill(turn: Turn, say: (text: string) => void, intro = ""): Promise<string | null> {
  const lead = intro && `${intro} `;
  const fail = (reason: string) => { say(lead + reason); return reason; };
  try {
    const dishes = await factsFor(turn, turn.cart.lines.map((line) => line.dish_id));
    assertWithinLimits(turn.state.limits, turn.cart.lines.map((line, index) => ({ dish: dishes[index]!, quantity: line.quantity })));
  } catch (error) {
    if (error instanceof AppError) return fail(error.message);
    throw error;
  }
  const result = await turn.commerce.call("preview_order");
  if (!result.ok) return fail(result.error.message);
  const { bill: cart, confirmation_id, expires_at, safety_note, confirmations_required } = result.data;
  const bill: Bill = { ...cart, confirmation_id, expires_at, safety_note };
  turn.cart = cart;
  turn.state.pending = { confirmation: digest(confirmation_id), second: null };
  const items = bill.lines.map((line) => `${line.quantity} × ${plainName(line.name)}`).join(", ");
  say(lead + wordsFor(turn.state.hinglish).bill({ items, restaurant: plainName(bill.restaurant!.name), total: bill.total, minutes: bill.eta_minutes, twice: confirmations_required === 2 }));
  turn.emit({ type: "bill", bill });
  return null;
}

// "make it two" and "do kar do" need no AI. Returns false when the model should handle the message.
async function justQuantity(turn: Turn, say: (text: string) => void): Promise<boolean> {
  const quantity = quantityOnly(turn.message);
  if (!quantity) return false;
  const words = wordsFor(turn.state.hinglish);
  const { lines } = turn.cart;
  if (lines.length === 0) {
    if (turn.state.shown.length > 0) return false; // "it" may be a dish we just suggested
    say(words.whichDish(quantity));
    return true;
  }
  if (lines.length > 1) {
    say(words.whichLine(quantity, lines.map((line) => plainName(line.name))));
    return true;
  }
  try {
    const result = await changeCart(turn, { action: "set", dish_id: lines[0]!.dish_id, quantity });
    if (result.ok) await showBill(turn, say);
    else say(words.cartKept(result.error.message));
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    say(words.cartKept(error.message));
  }
  return true;
}

async function askModel(turn: Turn, input: TurnInput, usage: Usage, say: (text: string) => void): Promise<void> {
  const steps = buildSteps(turn.user, turn.state, turn.cart, turn.message);
  const facts: Facts = { orderChecked: false, hasOrder: turn.state.lastOrderId !== null, cartChanged: false };
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const speaker = createSpeaker(facts, say);
    const reply = await input.model({
      system: SYSTEM, steps, signal: input.signal, onText: speaker.hear,
      tools: round < MAX_ROUNDS ? TOOLS : [], // the last round must be an answer
    });
    speaker.flush();
    usage.model_calls++;
    usage.input_tokens += reply.inputTokens;
    usage.output_tokens += reply.outputTokens;
    if (!usage.models.includes(reply.model)) usage.models.push(reply.model);
    if (reply.calls.length === 0) {
      if (facts.refusal !== undefined) return afterRefusal(turn, facts.refusal, facts.cartChanged, reply.text, say);
      if (!reply.text.trim()) say(wordsFor(turn.state.hinglish).notUnderstood);
      return suggest(turn, reply.text);
    }

    steps.push(...reply.steps);
    const done = new Map<string, string>(); // the same call twice in one round runs once
    let changes = 0;
    let problems = 0;
    let wantsBill = false;
    for (const call of reply.calls) {
      const key = JSON.stringify([call.name, call.arguments]);
      if (call.name === "show_bill") wantsBill = true;
      else if (!done.has(key)) {
        const result = await runTool(turn, call.name, call.arguments);
        if (!result.ok) {
          problems++;
          if (call.name === "change_cart" && !HINTS_FOR_MODEL.includes(result.error.code)) facts.refusal = result.error.message;
        } else if (call.name === "change_cart") changes++;
        else if (call.name === "track_order" || call.name === "cancel_order") facts.orderChecked = true;
        done.set(key, JSON.stringify(result.ok ? result.data : { error: result.error }));
      }
      const answer = done.get(key) ?? "The bill is shown after all changes succeed.";
      steps.push({ type: "function_result", name: call.name, call_id: call.id, result: [{ type: "text", text: answer }] });
    }
    if (changes > 0) facts.cartChanged = true;
    // A cart change or checkout request ends the turn with a bill written by code, so its numbers are always right.
    if (problems === 0 && (changes > 0 || wantsBill)) {
      if (reply.text.trim() && facts.refusal === undefined) say("\n\n");
      if (turn.cart.lines.length === 0) return say(wordsFor(turn.state.hinglish).cartEmpty);
      await showBill(turn, say, facts.refusal);
      return;
    }
  }
}

// The server said no, so its reason is the answer. The model's words are not shown: they may hold a total that is not in the cart.
async function afterRefusal(turn: Turn, reason: string, cartChanged: boolean, answer: string, say: (text: string) => void) {
  if (cartChanged) await showBill(turn, say, reason); // one of several changes worked
  else say(wordsFor(turn.state.hinglish).cartKept(reason));
  suggest(turn, answer); // cards with server facts for the dishes the model wanted to offer
}

// Cards for the dishes the answer talks about. Many restaurants sell the same dish, so restaurant and price decide.
export function pickNamed(found: DishFacts[], answer: string): DishFacts[] {
  const text = answer.toLowerCase();
  const plain = (name: string) => name.toLowerCase().replace(/\s*\(.*?\)|\s+\d+$/g, "").trim(); // "Dosa (Large)" → "dosa", "Cafe 12" → "cafe"
  const best = new Map<string, { score: number; dish: DishFacts }>();
  for (const dish of new Map(found.map((one) => [one.id, one])).values()) {
    const name = plain(dish.name);
    if (!text.includes(name)) continue;
    const score = (text.includes(dish.restaurant.toLowerCase()) ? 4 : text.includes(plain(dish.restaurant)) ? 2 : 0)
      + (new RegExp(`\\b${dish.price}\\b`).test(text) ? 2 : 0) + (text.includes(dish.name.toLowerCase()) ? 1 : 0);
    if (score > (best.get(name)?.score ?? -1)) best.set(name, { score, dish });
  }
  const names = [...best.keys()].filter((name) => ![...best.keys()].some((other) => other !== name && other.includes(name)));
  return names.sort((a, b) => text.indexOf(a) - text.indexOf(b)).map((name) => best.get(name)!.dish).slice(0, SUGGESTIONS_SHOWN);
}

function suggest(turn: Turn, answer: string): void {
  let picks = pickNamed(turn.found, answer);
  // The model sometimes says "not available" and forgets the alternatives that our search found. Then code shows them.
  if (picks.length === 0) picks = turn.found.filter((dish) => turn.substitutes.has(dish.id)).slice(0, SUGGESTIONS_SHOWN);
  turn.state.shown = picks.map((dish) => dish.id);
  if (picks.length) turn.emit({ type: "suggestions", items: picks.map((dish) => explain(turn, dish)) });
}

function explain({ user, state: { limits }, cart }: Turn, dish: DishFacts): Suggestion {
  const caps = [user.budget, limits.max_total].filter((cap) => typeof cap === "number");
  return { dish, why: whyItFits(dish, {
    avoided: [...user.allergens, ...limits.exclude_allergens], cap: caps.length ? Math.min(...caps) : null, cartTotal: cart.total,
  }) };
}
