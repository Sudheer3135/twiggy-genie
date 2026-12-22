import type { CartView } from "@/src/commerce/types.ts";
import type { CartChange } from "@/src/commerce/inputs.ts";

export type Profile = { diet: string; allergens: string[]; city: string; budget: number | null; location_estimated: boolean };
export type Session = { signedIn: boolean; profile: Profile | null };

export async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const reply = await fetch(path, method === "GET" ? {} : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}),
  });
  const data = await reply.json().catch(() => null);
  if (!reply.ok) throw new Error(data?.error?.message ?? "Request failed. Please try again.");
  return data as T;
}

export async function loadSession(): Promise<Session> {
  const reply = await fetch("/api/me");
  if (reply.status === 401) return { signedIn: false, profile: null };
  if (!reply.ok) throw new Error("Could not load your account. Please try again.");
  return { signedIn: true, profile: (await reply.json()).profile };
}

export const loadCart = () => send<CartView>("GET", "/api/cart");
export const editCart = (change: CartChange) => send<CartView>("POST", "/api/cart", change);

export const button = "rounded-lg bg-amber-700 px-4 py-2 font-medium text-white disabled:opacity-60";
export const field = "mt-1 block w-full rounded-lg border border-stone-400 bg-white px-3 py-2";
