import type { Suggestion } from "@/src/shared/events.ts";
import type { CartChange } from "@/src/backend/commerce/inputs.ts";
import type { trackOrder } from "@/src/backend/commerce/orders.ts";
import type { CartView } from "@/src/shared/cart.ts";

export type Profile = { diet: string; allergens: string[]; city: string; budget: number | null; address: string; location_estimated: boolean };
export type ProfileInput = Pick<Profile, "diet" | "allergens" | "city" | "budget"> & { address?: string };
export type Session = { signedIn: boolean; profile: Profile | null };
export type TrackedOrder = Awaited<ReturnType<typeof trackOrder>>;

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
  if (!reply.ok) throw new Error("Could not load your account. Please refresh the page.");
  return { signedIn: true, profile: (await reply.json()).profile };
}

export const signIn = (kind: "login" | "signup", email: string, password: string) => send("POST", `/api/auth/${kind}`, { email, password });
export const signOut = () => send("POST", "/api/auth/logout");
export const saveProfile = (profile: ProfileInput) => send("PUT", "/api/me", profile);
// A demo is a normal account with a random email and password that nobody keeps. It has its own empty cart.
export const startDemo = () => signIn("signup", `demo-${crypto.randomUUID()}@example.com`, crypto.randomUUID());

export const loadCart = () => send<CartView>("GET", "/api/cart");
export const editCart = (change: CartChange) => send<CartView>("POST", "/api/cart", change);
export const loadOrderAgain = async () => (await send<{ items: Suggestion[] }>("GET", "/api/orders/again")).items;
export const cancelOrder = (id: string) => send<TrackedOrder>("POST", `/api/orders/${id}/cancel`);

export const messageOf = (error: unknown) => error instanceof Error && error.message ? error.message : "Something went wrong. Please try again.";
export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;
