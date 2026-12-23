"use client";
import { useEffect, useState } from "react";
import type { Suggestion } from "@/src/agent/events.ts";
import type { CartView } from "@/src/commerce/types.ts";
import { loadOrderAgain } from "./api.ts";
import { Dishes } from "./Dishes.tsx";

// Ideas by Indian time of day. The food still has to pass every check when it is asked for.
const IDEAS: [until: number, question: string, ideas: string[]][] = [
  [11, "What would you like for breakfast?", ["Idli or dosa in 30 minutes", "Something light, not spicy", "Suggest breakfast under ₹200"]],
  [16, "What would you like for lunch?", ["Something spicy under ₹300", "A light lunch, not spicy", "Biryani for two"]],
  [19, "Time for a snack?", ["Chaat under ₹200", "Suggest a dessert under ₹200", "Thoda teekha snack chahiye"]],
  [24, "What would you like for dinner?", ["Something spicy under ₹300", "Dinner without dairy", "Suggest a dessert under ₹200"]],
];
const hourInIndia = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));

export function Welcome({ ask, cart, setCart, busy }: { ask: (text: string) => Promise<void>; cart: CartView | null; setCart: (cart: CartView) => void; busy: boolean }) {
  const [again, setAgain] = useState<Suggestion[]>([]);
  useEffect(() => { loadOrderAgain().then(setAgain, () => {}); }, []); // only a shortcut, so a failure stays quiet
  const hour = hourInIndia();
  const [, question, ideas] = IDEAS.find(([until]) => hour < until)!;
  return (
    <div className="max-w-[40rem] space-y-8">
      <div>
        <h2 className="text-2xl font-semibold">{question}</h2>
        <p className="mt-1 text-soft">Say the taste, your limit and how soon. English or Hinglish, both work.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {ideas.map((idea) => <button key={idea} type="button" className="btn btn-quiet px-4 font-normal" disabled={busy} onClick={() => void ask(idea)}>{idea}</button>)}
        </div>
      </div>
      {again.length > 0 && (
        <div>
          <h2 className="mb-3 text-lg font-semibold">Order again</h2>
          <Dishes items={again} cart={cart} setCart={setCart} locked={busy} />
        </div>
      )}
    </div>
  );
}
