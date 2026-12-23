// Reads hard limits from the user's own words. Code does this, not the model, so a limit is never forgotten.
import { AppError } from "../errors.ts";
import { ALLERGEN_WORDS, findConflict, normalizeAllergens, type Allergen, type Diet, type VegType } from "../policy/policy.ts";

export type Limits = {
  max_total?: number; // rupees for the whole cart
  max_eta_minutes?: number;
  diet?: Diet; // only ever stricter than the profile
  exclude_allergens: Allergen[];
};

// The dish fields Genie may use. Restaurant descriptions are left out on purpose: they are untrusted text.
export type DishFacts = {
  id: string; name: string; restaurant_id: string; restaurant: string; price: number; veg_type: VegType;
  jain_friendly: boolean; spice_level: number; listed_allergens: string[]; rating: number; eta_minutes: number;
};

const MONEY = String.raw`(₹|rs\.?|inr|rupees)?\s*(\d[\d,]*)(?:\s*(k)\b)?(?:\s*(?:/-|rs\b|rupees?\b|bucks\b|₹))?`;
const STRICT = `(?:under|below|less than|lower than|cheaper than)`;
const INCLUSIVE = `(?:within|at most|at max|max(?:imum)?(?: of)?|up ?to|not more than|no more than|(?:my |the )?budget(?: is| of|:)?(?: now)?)`;
const NOT_MONEY = String.raw`(?!\s*(?:%|people|persons?|stars?|spice|items?|plates?|dish|km\b|min|hour))`;
const PRICE_RULES: { pattern: RegExp; strict: boolean }[] = [
  { pattern: new RegExp(String.raw`\b(?:not|no) more than\s*${MONEY}${NOT_MONEY}`, "i"), strict: false },
  { pattern: new RegExp(String.raw`\b${STRICT}\s*${MONEY}${NOT_MONEY}`, "i"), strict: true },
  { pattern: new RegExp(String.raw`\b${INCLUSIVE}\s*${MONEY}${NOT_MONEY}`, "i"), strict: false },
  { pattern: new RegExp(String.raw`${MONEY}\s*(?:se kam|se neeche)\b`, "i"), strict: true },
  { pattern: new RegExp(String.raw`${MONEY}\s*(?:tak|ke andar|or less|max)\b`, "i"), strict: false },
];

const TIME = String.raw`(\d+|an?|half an|ek|aadhe)\s*(minutes?|mins?|hours?|hrs?|ghante|ghanta)\b`;
const TIME_RULES: { pattern: RegExp; strict: boolean }[] = [
  { pattern: new RegExp(String.raw`\b(?:not|no) more than\s*${TIME}`, "i"), strict: false },
  { pattern: new RegExp(String.raw`\b(?:under|below|less than|faster than)\s*${TIME}`, "i"), strict: true },
  { pattern: new RegExp(String.raw`\b(?:in|within|at most|max(?:imum)?|up ?to|by)\s*${TIME}`, "i"), strict: false },
  { pattern: new RegExp(String.raw`\b${TIME}\s*(?:mein|me|ke andar|tak|max|or less)\b`, "i"), strict: false },
];

function minutesOf(amount: string, unit: string): number {
  const count = /^\d+$/.test(amount) ? Number(amount) : /half|aadhe/i.test(amount) ? 0.5 : 1;
  return Math.floor(/^(h|g)/i.test(unit) ? count * 60 : count);
}

function readTime(text: string): { value?: number; rest: string } {
  for (const { pattern, strict } of TIME_RULES) {
    const match = pattern.exec(text);
    if (match) return { value: minutesOf(match[1]!, match[2]!) - (strict ? 1 : 0), rest: text.replace(match[0], " ; ") };
  }
  return { rest: text };
}

function readPrice(text: string): number | undefined {
  for (const { pattern, strict } of PRICE_RULES) {
    const match = pattern.exec(text);
    if (!match) continue;
    const amount = Number(match[2]!.replaceAll(",", "")) * (match[3] ? 1000 : 1);
    if (amount < 20 && !match[1]) continue; // "under 3" is not a food budget
    return amount - (strict ? 1 : 0);
  }
  return undefined;
}

const FOOD_WORD = `(?:${[...ALLERGEN_WORDS].map((word) => word.replaceAll("_", "[\\s-]")).sort((a, b) => b.length - a.length).join("|")})`;
const FOOD_LIST = String.raw`${FOOD_WORD}(?:\s*(?:,|/|&|and|or|aur|ya|and no|or any)\s*(?:any\s+)?${FOOD_WORD})*`;
const AVOID_RULES = [
  new RegExp(String.raw`\b(?:no|without|bina|avoid|exclude|skip|(?:allergic|allergy|intolerant) (?:to|of)|allergy hai|(?:can'?t|cannot|don'?t|do not) (?:eat|have|want|add|like|take))\s+(?:any\s+|the\s+)?(${FOOD_LIST})\b`, "gi"),
  new RegExp(String.raw`\b(${FOOD_LIST})(?:[\s-]*free\b|\s+(?:allergy|allergic|intoleran(?:t|ce)|(?:se |ki )allergy|ke bina|ke bagair|nahi|nahin|mat)\b)`, "gi"),
];

function readAllergens(text: string): Allergen[] {
  const found = new Set<Allergen>();
  for (const rule of AVOID_RULES) {
    for (const [, list] of text.matchAll(rule)) {
      for (const [word] of list!.matchAll(new RegExp(`\\b${FOOD_WORD}\\b`, "gi"))) {
        for (const allergen of normalizeAllergens([word])) found.add(allergen);
      }
    }
  }
  return [...found];
}

const STRICTNESS: Diet[] = ["nonveg", "eggetarian", "veg", "jain"];
const stricter = (a: Diet | undefined, b: Diet | undefined): Diet | undefined =>
  !a || (b && STRICTNESS.indexOf(b) > STRICTNESS.indexOf(a)) ? b : a;

function readDiet(text: string): Diet | undefined {
  if (/\bnot\s+(?:a\s+)?(?:jain|veg|vegetarian|vegan)\b/i.test(text)) return undefined;
  if (/\bjain\b/i.test(text)) return "jain";
  if (/\bvegan\b/i.test(text)) return "veg";
  if (/(?<!non[\s-]?)\b(?:vegetarian|shakahari|pure veg|only veg|veg only|(?:i am|i'm) veg|veg (?:food|khana|meal|lunch|dinner))\b/i.test(text)) return "veg";
  return /\beggetarian\b/i.test(text) ? "eggetarian" : undefined;
}

// A new number replaces the old one, because the user typed it. Diet and allergens only get stricter.
export function updateLimits(old: Limits, message: string): Limits {
  const text = message.replace(/[’‘]/g, "'");
  const time = readTime(text);
  const price = readPrice(time.rest);
  const diet = stricter(old.diet, readDiet(text));
  const vegan: Allergen[] = /\bvegan\b/i.test(text) ? ["dairy", "egg"] : [];
  const next: Limits = { ...old, exclude_allergens: [...new Set([...old.exclude_allergens, ...readAllergens(text), ...vegan])].sort() };
  if (time.value !== undefined) next.max_eta_minutes = time.value;
  if (price !== undefined) next.max_total = price;
  if (diet) next.diet = diet;
  return next;
}

// After an order the price, time and diet wishes are done. An allergy is kept for the whole chat.
export const limitsAfterOrder = (limits: Limits): Limits => ({ exclude_allergens: limits.exclude_allergens });

export const wantsLessSpice = (message: string) =>
  /\b(?:less spicy|less spice|milder|not (?:so|too|that) spicy|kam (?:spicy|teekha|tikha|mirch))\b/i.test(message);

// Why a dish breaks what the user asked for in this chat, or null if it fits. The server checks the profile separately.
export function whyNotDish(limits: Limits, dish: DishFacts, quantity = 1): string | null {
  const conflict = findConflict({ diet: limits.diet ?? "nonveg", allergens: limits.exclude_allergens }, {
    id: dish.id, name: dish.name, vegType: dish.veg_type, jainFriendly: dish.jain_friendly, allergens: dish.listed_allergens,
  });
  if (conflict) return conflict.message;
  if (limits.max_eta_minutes !== undefined && dish.eta_minutes > limits.max_eta_minutes) {
    return `${dish.name} takes ${dish.eta_minutes} minutes, but you asked for at most ${limits.max_eta_minutes}.`;
  }
  const cost = dish.price * quantity;
  if (limits.max_total !== undefined && cost > limits.max_total) {
    return `${quantity} × ${dish.name} costs ₹${cost}, but your limit in this chat is ₹${limits.max_total}. To change it, say for example "budget ${Math.ceil(cost / 100) * 100}".`;
  }
  return null;
}

export function assertWithinLimits(limits: Limits, lines: { dish: DishFacts; quantity: number }[]): void {
  for (const { dish, quantity } of lines) {
    const reason = whyNotDish(limits, dish, quantity);
    if (reason) throw new AppError("CHAT_LIMIT", reason);
  }
  const total = lines.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0);
  if (limits.max_total !== undefined && total > limits.max_total) {
    throw new AppError("CHAT_LIMIT", `The cart would be ₹${total}, but your limit in this chat is ₹${limits.max_total}. To change it, say for example "budget ${Math.ceil(total / 100) * 100}".`);
  }
}

