"use client";
import { useCallback, useEffect, useState } from "react";
import type { CartView } from "@/src/commerce/types.ts";
import { LoginForm, ProfileForm } from "./ui/Account.tsx";
import { loadCart, loadSession, type Profile, send, type Session } from "./ui/api.ts";
import { Cart } from "./ui/Cart.tsx";
import { Chat } from "./ui/Chat.tsx";
import { useChat } from "./ui/useChat.ts";

function Ordering() {
  const [cart, setCart] = useState<CartView | null>(null);
  const [problem, setProblem] = useState("");
  const chat = useChat(cart, setCart);
  useEffect(() => { loadCart().then(setCart, () => setProblem("Could not load your cart. Please refresh.")); }, []);
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
      <Chat {...chat} />
      <div>{cart ? <Cart cart={cart} setCart={setCart} locked={chat.busy} /> : <p>{problem || "Loading your cart…"}</p>}</div>
    </div>
  );
}

const describe = ({ diet, allergens, city, budget }: Profile) =>
  [city, diet, allergens.length ? `no ${allergens.join(", ").replaceAll("_", " ")}` : "no allergies saved", budget ? `₹${budget} budget` : "no budget limit"].join(" · ");

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage("");
    try {
      await work();
      setSession(await loadSession());
      setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => { void run(async () => {}, ""); }, [run]);

  const profile = session?.profile ?? null;
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <header className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Twiggy Genie</h1>
        {session?.signedIn && <button type="button" className="underline" disabled={busy}
          onClick={() => void run(() => send("POST", "/api/auth/logout"), "Logged out.")}>Log out</button>}
      </header>
      <p role="status" className="my-2 min-h-6">{message}</p>
      {session && !session.signedIn && <LoginForm run={run} busy={busy} />}
      {session?.signedIn && !profile && <ProfileForm profile={null} run={run} busy={busy} />}
      {profile && (
        <>
          <details className="mb-4">
            <summary>{describe(profile)}</summary>
            <div className="py-4"><ProfileForm profile={profile} run={run} busy={busy} /></div>
          </details>
          {/* A changed profile starts a new chat, because old suggestions may no longer fit. */}
          <Ordering key={JSON.stringify(profile)} />
        </>
      )}
    </main>
  );
}
