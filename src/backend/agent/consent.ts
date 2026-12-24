// Understands short replies without any AI. Only a complete, clear yes counts as approval.
const clean = (message: string) => message.toLowerCase().replace(/[’‘]/g, "'")
  .replace(/[^\p{L}\p{M}\p{N}']+/gu, " ").trim();

const YES = "(?:yes|yeah|yep|yup|haan|han|haa|ha|ji|ji haan|haan ji|हाँ|हां|जी)";
const ACTION = "(?:(?:please )?(?:place|confirm|approve)(?: (?:it|the order|this order|my order|order|the bill|this bill))?"
  + "|go ahead(?: and (?:place|order) it)?|i (?:confirm|approve)|order it|order (?:place )?kar ?do|place kar ?do|confirm kar ?do)";
const FILLER = "(?:please|thanks|thank you|ji|bhai|genie)";
const APPROVAL = new RegExp(`^(?:${YES}(?: ${YES})?(?: ${ACTION}| kar ?do)?|${ACTION})(?: ${FILLER})?$`, "u");
const NAMES_ACTION = new RegExp(`(?:^| )${ACTION}(?: ${FILLER})?$`, "u");
const VAGUE = /^(?:|ok|okay|k|hmm|sure|fine|good|great|done|cool|nice|perfect|sounds good|theek hai|thik hai|accha|achha)$/u; // "" is an emoji alone
const REFUSAL = /^(?:no|nope|nahi|nahin|na|not now|don't|do not|stop|wait|ruko|cancel|cancel it|mat karo|no thanks|no thank you|don't (?:place|order)(?: it)?)$/u;

// The whole message must match. "Yes, but make it two" has extra words, so it is an edit and not a yes.
export const isApproval = (message: string) => APPROVAL.test(clean(message));
// "Place the order" also makes sense when no bill is on screen. A bare "yes" does not.
export const asksToOrder = (message: string) => isApproval(message) && NAMES_ACTION.test(clean(message));
export const isVague = (message: string) => VAGUE.test(clean(message));
export const isRefusal = (message: string) => REFUSAL.test(clean(message));

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
};
const NUMBER = `(\\d{1,3}|${Object.keys(NUMBERS).join("|")})`;
const LEAD = `(?:${YES} )?(?:(?:but|par|lekin) )?(?:please )?`;
const QUANTITY_RULES = [
  new RegExp(`^${LEAD}(?:make|change) (?:it|that|this)(?: to)? ${NUMBER}(?: ${FILLER})?$`, "u"),
  new RegExp(`^${LEAD}(?:ise |isko |usko )?${NUMBER} (?:kar ?do|kar ?dijiye|kardo)(?: ${FILLER})?$`, "u"), // "do kar do" = make it two
];

// "make it two" → 2. Returns null when the message says anything more than a new quantity.
export function quantityOnly(message: string): number | null {
  for (const rule of QUANTITY_RULES) {
    const word = rule.exec(clean(message))?.[1];
    if (word) return (NUMBERS[word] ?? Number(word)) || null;
  }
  return null;
}

// Two or more common Hindi words mean Hinglish. One alone, such as "do" or "me", may be English.
const HINDI = /^(?:hai|hain|ho|ka|ke|ki|ko|kar|karo|karna|karu|karun|mein|aap|aapko|aapka|chahenge|mangwana|isme|ismein|inme|inmein|mujhe|mera|meri|aur|nahi|nahin|haan|bina|kuch|kya|kitna|kitni|kitne|bataiye|chahiye|chahie|do|de|dena|dijiye|par|se|yeh|ye|wala|wali|accha|achha|theek|thoda|zyada|kam|khana|bhai|ji|batao|dikhao|teekha|abhi|jaldi|aaj|ek|teen|badal|hata|wo|woh|toh|bhi)$/;
export function isHinglish(message: string): boolean {
  const words = clean(message).split(" ");
  if (/\p{Script=Devanagari}/u.test(message)) return true;
  const hindi = new Set(words.filter((word) => HINDI.test(word))).size;
  return hindi >= 2 || (hindi === 1 && words.length <= 2 && !["do", "de", "par", "se", "ho", "ye"].includes(words.find((word) => HINDI.test(word))!));
}

// "quantity badal do" asks for a change but gives no amount. Here "do" is part of the verb, not the number two.
const AMOUNT = new RegExp(`(?:^| )(?:\\d+|${Object.keys(NUMBERS).filter((word) => word !== "do").join("|")}`
  + "|(?<!(?:^| )(?:badal|kar|de|hata|laga|bana|daal|rakh) )do(?! not)|more|another|extra|aur|double|half|couple|dozen|single)(?= |$)", "u");
export const namesAmount = (message: string) => AMOUNT.test(clean(message));

// "Get me a light lunch" orders food. "Suggest a lunch" or a question only asks for ideas.
export const wantsToOrder = (message: string) => /\b(?:order|get me|bring me|i want|i need|for (?:two|2)|mangwa\w*|manga ?do)\b/i.test(message)
  && !/\b(?:suggest|show|recommend|which|what|kya|dikhao|batao|don't|not order|my order|cancel|track)\b|\?/i.test(message);

export const asksToCancelOrder = (message: string) => /\bcancel/i.test(message) && !/\b(?:don'?t|do not|mat)\b/i.test(message);
