// The sentences that code writes itself, in English and in Hinglish. Numbers and names always come from the server.
import { asksToOrder, isApproval, isHinglish } from "./consent.ts";

// "Yes" and the page's own buttons say nothing about language, so the chat keeps the one it had.
export function chatLanguage(wasHinglish: boolean | undefined, message: string): boolean {
  if (isHinglish(message)) return true;
  const neutral = isApproval(message) || asksToOrder(message) || message.trim().split(/\s+/).length < 3;
  return neutral ? wasHinglish ?? false : false;
}

type Bill = { items: string; restaurant: string; total: number; minutes: number | null; twice: boolean };
const english = {
  notPlaced: "Okay, I have not placed it. Your cart is still here. What would you like to change?",
  needClearYes: "Just to be sure, I need a clear yes for this bill.",
  checkLatest: "Please check the latest bill before you approve it.",
  placed: (total: number, minutes: number) => `Your order is placed. Total ₹${total}, about ${minutes} minutes. This is a simulated order, so no payment was taken.`,
  yesAgain: (total: number) => `This order is ₹${total}, which is above ₹2,000. Nothing is placed yet. Please say yes once more to place it.`,
  newBill: (reason: string) => `${reason} Nothing was placed. Here is a new bill.`,
  bill: ({ items, restaurant, total, minutes, twice }: Bill) => `${items} from ${restaurant}. Total ₹${total}, about ${minutes} minutes. `
    + `${twice ? "It is above ₹2,000, so I will ask you twice. " : ""}Say yes to place it, or tell me what to change.`,
  whichDish: (count: number) => `Which dish would you like ${count} of? Your cart is empty right now.`,
  whichLine: (count: number, names: string[]) => `Which one should I make ${count}: ${names.join(" or ")}?`,
  cartKept: (reason: string) => `${reason} I left your cart as it was.`,
  notUnderstood: "Sorry, I did not get that. Which dish or cuisine would you like?",
  cartEmpty: "Your cart is empty now. What would you like to eat?",
};
const hinglish: typeof english = {
  notPlaced: "Theek hai, maine order place nahi kiya. Aapka cart waisa hi hai. Kya badalna hai?",
  needClearYes: "Pakka karne ke liye, is bill par saaf haan boliye.",
  checkLatest: "Haan bolne se pehle naya bill dekh lijiye.",
  placed: (total, minutes) => `Aapka order place ho gaya. Total ₹${total}, lagbhag ${minutes} minute. Yeh simulated order hai, koi payment nahi liya gaya.`,
  yesAgain: (total) => `Yeh order ₹${total} ka hai, yaani ₹2,000 se zyada. Abhi kuch place nahi hua. Place karne ke liye ek baar aur haan boliye.`,
  newBill: (reason) => `${reason} Kuch place nahi hua. Yeh raha naya bill.`,
  bill: ({ items, restaurant, total, minutes, twice }) => `${restaurant} se ${items}. Total ₹${total}, lagbhag ${minutes} minute. `
    + `${twice ? "Yeh ₹2,000 se zyada hai, isliye main do baar poochunga. " : ""}Place karne ke liye haan boliye, ya bataiye kya badalna hai.`,
  whichDish: (count) => `Kaunsi dish ${count} chahiye? Aapka cart abhi khaali hai.`,
  whichLine: (count, names) => `Kiski quantity ${count} karun: ${names.join(" ya ")}?`,
  cartKept: (reason) => `${reason} Aapka cart waisa hi hai.`,
  notUnderstood: "Maaf kijiye, samajh nahi aaya. Kaunsi dish ya cuisine chahiye?",
  cartEmpty: "Aapka cart ab khaali hai. Kya khana chahenge?",
};
export const wordsFor = (isHindi: boolean | undefined) => isHindi ? hinglish : english;
