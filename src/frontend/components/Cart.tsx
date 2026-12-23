"use client";
import { useState } from "react";
import type { CartChange } from "@/src/backend/commerce/inputs.ts";
import type { CartView } from "@/src/shared/cart.ts";
import { editCart, messageOf, rupees } from "../api.ts";
import { MinusIcon, PlusIcon } from "./icons.tsx";

export const countItems = (cart: CartView | null) => cart?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0;
type Props = { cart: CartView | null; setCart: (cart: CartView) => void; locked: boolean; onReview: () => void };

// Works without the AI. Every number shown here came from the server.
export function Cart({ cart, setCart, locked, onReview }: Props) {
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const off = locked || saving;

  async function change(edit: CartChange) {
    setSaving(true);
    setProblem("");
    try {
      setCart(await editCart(edit));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setSaving(false);
    }
  }
  if (!cart) return <p className="text-soft">Loading your cart…</p>;
  if (cart.lines.length === 0) return <p className="text-soft">Nothing here yet. Ask Genie for a dish, or add one from a suggestion.</p>;
  const used = cart.budget ? Math.min(100, Math.round((cart.total / cart.budget) * 100)) : 0;
  return (
    <div aria-busy={saving}>
      <p className="text-soft">{cart.restaurant?.name}, about {cart.eta_minutes} minutes</p>
      <ul className="my-3 divide-y divide-line">
        {cart.lines.map(({ dish_id, name, quantity, line_total }) => (
          <li key={dish_id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3">
            <span className="min-w-0 font-semibold">{name}</span>
            <span className="text-right tabular-nums">{rupees(line_total)}</span>
            <span className="flex w-fit items-center gap-1 rounded-xl border border-line">
              <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-sand disabled:opacity-50" disabled={off} aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`}
                onClick={() => void change(quantity === 1 ? { action: "remove", dish_id } : { action: "set", dish_id, quantity: quantity - 1 })}><MinusIcon /></button>
              <span className="min-w-6 text-center font-semibold tabular-nums">{quantity}</span>
              <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-sand disabled:opacity-50" disabled={off} aria-label={`One more ${name}`}
                onClick={() => void change({ action: "set", dish_id, quantity: quantity + 1 })}><PlusIcon /></button>
            </span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between border-t border-line pt-3 text-lg font-semibold"><span>Total</span><span key={cart.total} className="animate-arrive tabular-nums">{rupees(cart.total)}</span></p>
      {cart.budget !== null && (
        <div className="mt-2 text-sm text-soft">
          <div aria-hidden="true" className="mb-1 h-1.5 overflow-hidden rounded-full bg-sand"><div className="h-full rounded-full bg-ink transition-[width] duration-200" style={{ width: `${used}%` }} /></div>
          {cart.budget_remaining! >= 0 ? `${rupees(cart.budget_remaining!)} left of your ${rupees(cart.budget)} budget` : `${rupees(-cart.budget_remaining!)} over your ${rupees(cart.budget)} budget`}
        </div>
      )}
      {problem && <p role="alert" className="mt-3 text-bad">{problem}</p>}
      <button type="button" className="btn btn-main mt-4 w-full" disabled={off} onClick={onReview}>Review bill</button>
      <p className="mt-2 text-center text-sm text-soft">You approve the bill before anything is ordered.</p>
    </div>
  );
}
