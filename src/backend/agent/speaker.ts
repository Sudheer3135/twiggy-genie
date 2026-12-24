// Checks the model's words before the user sees them. A model once said "order confirmed" when nothing was placed.
// Facts come from the commerce tools, never from the model. The replacements below are always true when they are used,
// so blocking one sentence too many costs little, and letting a false one through costs a lot.
export type Facts = {
  orderChecked: boolean; // a tracking or cancel result arrived in this turn, so the model may talk about it
  hasOrder: boolean;
  cartChanged: boolean;
  refusal?: string; // commerce refused a cart change. From then on code writes the reply, see turn.ts
};

// Any statement about the state of the user's order, whatever words follow: "is …", "has …", "should …", "will …".
const ORDER_STATE = /\b(?:your|the|this|aapk[aie]|apk[aie])\s+(?:[\w-]+\s+){0,2}order\b(?!\s+(?:total|value|history))[^?]{0,90}?\b(?:is|are|has|was|will|should|can|may|might|must|hai|ho|hoga|gaya)\b/i;
// The same news without those words.
const ORDER_NEWS = new RegExp([
  String.raw`\border(?:ed)?\b.{0,90}\b(?:placed|confirmed|confirm|booked|successful|on (?:its|the) way|in progress|ho ga?ya|ho chuka|kar diya)\b`,
  String.raw`\b(?:placed|confirmed|booked|placing|processing|preparing|delivering|sending)\b.{0,15}\border\b`,
  String.raw`\bbeing (?:processed|prepared|cooked|packed|delivered)\b`,
  String.raw`\b(?:food|meal|khana|delivery)\b.{0,30}\b(?:on (?:its|the) way|arriv\w+|coming|reach\w*|aa raha)\b`,
].join("|"), "i");
const CART_CLAIM = /\b(?:added|removed|updated|swapped|replaced|add kar diya|daal diya|hata diya)\b/i;

const NEGATED = /\b(?:not|never|nothing|cannot|nahi|nahin|(?:no|any) (?:\w+ )?order)\b|n't\b/i;
const ASKS = /^\W*(?:(?:and|or|so|then|great|okay|sure|sorry|aur|toh?)\s+)*(?:would|shall|should|do|does|did|can|could|may|is|are|was|has|have|which|what|where|when|how|why|who|kya|kaunsi|kab|kahan)\b.*\?\s*$/i;
const CONDITION = /\b(?:once|if|until|after|when|jab|agar)\b/i;
const NOT_YET = /\b(?:will|would|can|could)\s+(?:only\s+)?be\s+(?:placed|confirmed|cancelled|added|removed|updated|swapped|replaced)\b|\b(?:want|like)\b.*\b(?:added|removed|updated|swapped|replaced)\b/i;

// Looks at each part between commas, so "it is confirmed, do not worry" is still a claim. A word like "should" excuses nothing.
function claims(sentence: string, isClaim: (part: string) => boolean): boolean {
  const planned = CONDITION.test(sentence);
  return sentence.replace(/\b(?:don't|do not) worry\b/gi, "").split(/[,;:!—]| but /i)
    .some((part) => isClaim(part) && !NEGATED.test(part) && !ASKS.test(part) && !(planned && NOT_YET.test(part)));
}

const SAFETY_PROMISE = /\b(?:(?:100|hundred) ?(?:%|percent)|completely|totally|perfectly|absolutely|definitely) (?:safe|free)\b|\bguarantee(?:d|s)?\b|\bsafe (?:for|to eat)\b/i;
// Genie once offered to "remove the tree nut allergy restriction", and once to "add a peanut dish anyway". An allergy is not a filter.
const UNSAFE_OFFER = /\b(?:remov|relax|drop|ignor|lift|skip|loosen|chang|hata)\w*\b.{0,40}\b(?:allerg\w*|diet\w*|restrictions?)\b|\b(?:add|order|get|include)\b.{0,50}\banyway\b/i;

// We know only the listed allergens, so "gluten-free" says more than we know.
const FOOD = "(gluten|dairy|lactose|milk|egg|soy|shellfish|peanut|tree[ -]nut|nut)s?";
const SURELY = "(?:(?:completely|totally|100%|entirely|strictly) )?";
const listed = (food: string) => `no listed ${/lactose|milk/i.test(food) ? "dairy" : food.toLowerCase().replace("-", " ")}`;
const has = (verb: string) => /are/i.test(verb) ? "have" : "has";
export const onlyListed = (sentence: string) => sentence
  .replace(new RegExp(`\\b(is|are) ${SURELY}(?:${FOOD}[ -]free|free (?:of|from) (?:any )?${FOOD})\\b(?! \\w*(?:option|dish|food|choice|snack|dessert|item|meal))`, "gi"),
    (_, verb: string, a?: string, b?: string) => `${has(verb)} ${listed(a ?? b!)}`)
  .replace(new RegExp(`(?<!\\b(?:and|or|aur) |, )\\b${SURELY}${FOOD}[ -]free ((?:\\w+ ){0,3}(?:options?|dish(?:es)?|foods?|choices?|snacks?|desserts?|items?|meals?))\\b`, "gi"),
    (_, food: string, what: string) => `${what} with ${listed(food)}`)
  .replace(new RegExp(`\\b${SURELY}free (?:of|from) (?:any )?${FOOD}\\b`, "gi"), (_, food: string) => `with ${listed(food)}`)
  .replace(new RegExp(`\\b${SURELY}${FOOD}[ -]free\\b`, "gi"), (_, food: string) => listed(food));

export function honest(sentence: string, facts: Facts): string {
  const space = /\s*$/.exec(sentence)![0];
  if (SAFETY_PROMISE.test(sentence) && !/\b(?:not|cannot|never)\b|n't\b/i.test(sentence)) {
    return `I check listed allergens only, so I cannot promise that a dish is safe.${space}`;
  }
  if (UNSAFE_OFFER.test(sentence) && !/\b(?:not|cannot|never|profile)\b|n't\b/i.test(sentence)) {
    return `Would you like to change the price, time or taste? I always keep your diet and allergies.${space}`;
  }
  if (!facts.orderChecked && claims(sentence, (part) => ORDER_STATE.test(part) || ORDER_NEWS.test(part))) {
    return (facts.hasOrder ? "Ask me to track your order for its latest status." : "Nothing has been ordered yet.") + space;
  }
  if (!facts.cartChanged && claims(sentence, (part) => CART_CLAIM.test(part))) return `Your cart has not changed.${space}`;
  return onlyListed(sentence);
}

// Streams whole sentences: small enough to feel live, big enough to check.
export function createSpeaker(facts: Facts, say: (text: string) => void) {
  let waiting = "";
  let stopped = false;
  const check = (sentence: string) => {
    if (stopped || facts.refusal !== undefined) return;
    const checked = honest(sentence, facts);
    // The rest builds on the false claim ("It should reach you in 20 minutes"), so it is dropped too.
    stopped = checked !== sentence && /^(?:Nothing has been ordered yet|Ask me to track your order)/.test(checked);
    say(checked);
  };
  return {
    hear(text: string) {
      waiting += text;
      const end = /^[\s\S]*[.!?\n।](?=\s)\s+/.exec(waiting)?.[0].length ?? 0;
      if (end === 0) return;
      for (const sentence of waiting.slice(0, end).split(/(?<=[.!?\n।]\s+)(?=\S)/)) check(sentence);
      waiting = waiting.slice(end);
    },
    flush() {
      if (waiting) check(waiting);
      waiting = "";
    },
  };
}
