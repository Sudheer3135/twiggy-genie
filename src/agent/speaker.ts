// Checks the model's words before the user sees them. A model once said "order confirmed" when nothing was placed.
const ORDER_CLAIM = /\border(?:ed)?\b.{0,40}\b(?:placed|confirmed|confirm|booked|successful|on (?:its|the) way|ho ga?ya|ho chuka|kar diya)\b|\b(?:placed|confirmed|booked)\b.{0,15}\border\b/i;
const CART_CLAIM = /\b(?:added|removed|updated|swapped|replaced|add kar diya|daal diya|hata diya)\b/i;
const NOT_A_CLAIM = /\b(?:not|no|nothing|never|yet|nahi|nahin|once|before|until|if|when|jab|to confirm|to place|want|would|should|shall|can|say)\b|n't\b|\?\s*$/i;

export type Facts = { orderChecked: boolean; hasOrder: boolean; cartChanged: boolean };

export function honest(sentence: string, facts: Facts): string {
  if (NOT_A_CLAIM.test(sentence)) return sentence;
  const space = /\s*$/.exec(sentence)![0];
  if (ORDER_CLAIM.test(sentence) && !facts.orderChecked) {
    return (facts.hasOrder ? "Ask me to track your order for its latest status." : "Nothing has been ordered yet.") + space;
  }
  if (CART_CLAIM.test(sentence) && !facts.cartChanged) return `Your cart has not changed.${space}`;
  return sentence;
}

// Streams whole sentences: small enough to feel live, big enough to check.
export function createSpeaker(facts: Facts, say: (text: string) => void) {
  let waiting = "";
  return {
    hear(text: string) {
      waiting += text;
      const end = /^[\s\S]*[.!?\n।](?=\s)\s+/.exec(waiting)?.[0].length ?? 0;
      if (end === 0) return;
      for (const sentence of waiting.slice(0, end).split(/(?<=[.!?\n।]\s+)(?=\S)/)) say(honest(sentence, facts));
      waiting = waiting.slice(end);
    },
    flush() {
      if (waiting) say(honest(waiting, facts));
      waiting = "";
    },
  };
}
