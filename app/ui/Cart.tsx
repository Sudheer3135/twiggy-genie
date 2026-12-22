"use client";
import { useState } from "react";
import type { CartChange } from "@/src/commerce/inputs.ts";
import type { CartView } from "@/src/commerce/types.ts";
import { editCart } from "./api.ts";

const small = "h-9 w-9 rounded-lg border border-stone-400 disabled:opacity-50";

// Works without the AI. Every number shown here came from the server.
export function Cart({ cart, setCart, locked }: { cart: CartView; setCart: (cart: CartView) => void; locked: boolean }) {
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const off = locked || saving;

  async function change(edit: CartChange) {
    setSaving(true);
    setProblem("");
    try {
      setCart(await editCart(edit));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not change the cart.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Cart" className="rounded-xl bg-white p-4 md:sticky md:top-6">
      <h2 className="text-lg font-semibold">Your cart</h2>
      {cart.lines.length === 0 ? <p>Your cart is empty.</p> : (
        <>
          <p className="text-sm">{cart.restaurant?.name}</p>
          <ul className="my-3 space-y-3">
            {cart.lines.map(({ dish_id, name, quantity, line_total }) => (
              <li key={dish_id}>
                <p className="flex justify-between gap-3"><span>{name}</span><span>₹{line_total}</span></p>
                <div className="mt-1 flex items-center gap-3">
                  <button type="button" className={small} disabled={off} aria-label={`One less ${name}`}
                    onClick={() => void change(quantity === 1 ? { action: "remove", dish_id } : { action: "set", dish_id, quantity: quantity - 1 })}>−</button>
                  <span>{quantity}</span>
                  <button type="button" className={small} disabled={off} aria-label={`One more ${name}`}
                    onClick={() => void change({ action: "set", dish_id, quantity: quantity + 1 })}>+</button>
                </div>
              </li>
            ))}
          </ul>
          <p className="flex justify-between border-t border-stone-300 pt-2 font-semibold"><span>Total</span><span>₹{cart.total}</span></p>
          <p className="text-sm">About {cart.eta_minutes} minutes{cart.budget_remaining !== null && `, ₹${cart.budget_remaining} left in your budget`}</p>
          <p className="mt-2 text-sm">Type “place the order” to see your bill.</p>
        </>
      )}
      {problem && <p role="alert" className="mt-2 text-red-800">{problem}</p>}
    </section>
  );
}
