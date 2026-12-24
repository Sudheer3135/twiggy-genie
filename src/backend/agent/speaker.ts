// Checks the model's words before the user sees them. A model once said "order confirmed" when nothing was placed.
const ORDER_CLAIM = /\border(?:ed)?\b.{0,90}\b(?:placed|confirmed|confirm|booked|successful|on (?:its|the) way|being (?:processed|prepared|made|delivered)|in progress|ho ga?ya|ho chuka|kar diya)\b|\b(?:placed|confirmed|booked)\b.{0,15}\border\b/i;
const CART_CLAIM = /\b(?:added|removed|updated|swapped|replaced|add kar diya|daal diya|hata diya)\b/i;
const SAFETY_PROMISE = /\b(?:(?:100|hundred) ?(?:%|percent)|completely|totally|perfectly|absolutely|definitely) (?:safe|free)\b|\bguarantee(?:d|s)?\b|\bsafe (?:for|to eat)\b/i;
// Genie once offered to "remove the tree nut allergy restriction", and once to "add a peanut dish anyway". An allergy is not a filter.
const UNSAFE_OFFER = /\b(?:remov|relax|drop|ignor|lift|skip|loosen|chang|hata)\w*\b.{0,40}\b(?:allerg\w*|diet\w*|restrictions?)\b|\b(?:add|order|get|include)\b.{0,50}\banyway\b/i;
const NOT_A_CLAIM = /\b(?:not|no|nothing|never|yet|nahi|nahin|once|before|until|if|when|jab|to confirm|to place|want|would|should|shall|can|say)\b|n't\b|\?\s*$/i;

export type Facts = { orderChecked: boolean; hasOrder: boolean; cartChanged: boolean; refusal?: string }; // refusal: why the last cart change was refused

export function honest(sentence: string, facts: Facts): string {
  const space = /\s*$/.exec(sentence)![0];
  if (SAFETY_PROMISE.test(sentence) && !/\b(?:not|cannot|never)\b|n't\b/i.test(sentence)) {
    return `I check listed allergens only, so I cannot promise that a dish is safe.${space}`;
  }
  if (UNSAFE_OFFER.test(sentence) && !/\b(?:not|cannot|never|profile)\b|n't\b/i.test(sentence)) {
    return `Would you like to change the price, time or taste? I always keep your diet and allergies.${space}`;
  }
  if (NOT_A_CLAIM.test(sentence)) return sentence;
  if (ORDER_CLAIM.test(sentence) && !facts.orderChecked) {
    return (facts.hasOrder ? "Ask me to track your order for its latest status." : "Nothing has been ordered yet.") + space;
  }
  if (CART_CLAIM.test(sentence) && !facts.cartChanged) return `Your cart has not changed.${facts.refusal ? ` ${facts.refusal}` : ""}${space}`;
  return sentence;
}

// Streams whole sentences: small enough to feel live, big enough to check.
// After a false claim the rest of the text is dropped, because it builds on the claim ("It should reach you in 20 minutes").
export function createSpeaker(facts: Facts, say: (text: string) => void) {
  let waiting = "";
  let stopped = false;
  const check = (sentence: string) => {
    if (stopped) return;
    const checked = honest(sentence, facts);
    stopped = checked !== sentence && (checked.startsWith("Nothing has been ordered yet.") || (facts.refusal !== undefined && checked.includes(facts.refusal)));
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
