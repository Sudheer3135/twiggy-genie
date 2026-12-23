"use client";
import { useState } from "react";
import type { Suggestion } from "@/src/agent/events.ts";
import type { CartView } from "@/src/commerce/types.ts";
import { editCart, messageOf, rupees } from "./api.ts";
import { FoodMark, PlusIcon } from "./icons.tsx";

// Adding from here goes straight to the cart, so it is instant and works without the AI.
export function Dishes({ items, cart, setCart, locked }: { items: Suggestion[]; cart: CartView | null; setCart: (cart: CartView) => void; locked: boolean }) {
  const [saving, setSaving] = useState("");
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);

  async function add(dish_id: string) {
    setSaving(dish_id);
    setProblem(null);
    try {
      setCart(await editCart({ action: "add", dish_id }));
    } catch (error) {
      setProblem({ id: dish_id, text: messageOf(error) });
    } finally {
      setSaving("");
    }
  }
  return (
    <ul className="divide-y divide-line rounded-2xl border border-line bg-paper">
      {items.map(({ dish, why }) => {
        const inCart = cart?.lines.find((line) => line.dish_id === dish.id)?.quantity ?? 0;
        return (
          <li key={dish.id} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 p-4">
            <div className="min-w-0">
              <h3 className="font-semibold"><span className="mr-2 inline-flex align-[-2px]"><FoodMark type={dish.veg_type} /></span>{dish.name}</h3>
              <p className="text-sm text-soft">{dish.restaurant}, dish rating {dish.rating}</p>
            </div>
            <p className="text-right font-semibold tabular-nums">{rupees(dish.price)}</p>
            <p className="text-sm"><span className="font-semibold">Why this fits: </span>{why.join(", ").replace(/, (.)/g, (_, letter: string) => `, ${letter.toLowerCase()}`)}</p>
            <button type="button" className="btn btn-quiet self-end px-3" disabled={locked || saving !== ""} aria-label={`Add ${dish.name} to cart`} onClick={() => void add(dish.id)}>
              <PlusIcon />{saving === dish.id ? "Adding" : inCart ? `${inCart} in cart` : "Add"}
            </button>
            {problem?.id === dish.id && <p role="alert" className="col-span-2 text-sm text-bad">{problem.text}</p>}
          </li>
        );
      })}
    </ul>
  );
}
