"use client";
import { useCallback, useEffect, useState } from "react";
import type { CartView } from "@/src/shared/cart.ts";
import { loadCart, loadSession, messageOf, type Profile, rupees, type Session, saveProfile, signIn, signOut, startDemo } from "@/src/frontend/api.ts";
import { Cart } from "@/src/frontend/components/Cart.tsx";
import { Chat } from "@/src/frontend/components/Chat.tsx";
import { EditIcon, FoodMark, Mark } from "@/src/frontend/components/icons.tsx";
import { LoginForm } from "@/src/frontend/components/LoginForm.tsx";
import { ProfileForm } from "@/src/frontend/components/ProfileForm.tsx";
import { Sheet } from "@/src/frontend/components/Sheet.tsx";
import { forgetChat, useChat } from "@/src/frontend/hooks/useChat.ts";
import { Welcome } from "@/src/frontend/components/Welcome.tsx";

function Ordering({ onError }: { onError: (text: string) => void }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const chat = useChat(cart, setCart);
  useEffect(() => { loadCart().then(setCart, (error) => onError(messageOf(error))); }, [onError]);
  const review = () => { setCartOpen(false); void chat.ask("Place the order"); };
  const panel = <Cart cart={cart} setCart={setCart} locked={chat.busy} onReview={review} />;
  return (
    <>
      <Chat {...chat} cart={cart} setCart={setCart} openCart={() => setCartOpen(true)} welcome={<Welcome ask={chat.ask} cart={cart} setCart={setCart} busy={chat.busy} />} />
      <aside aria-label="Cart" className="hidden w-[23rem] shrink-0 overflow-y-auto border-l border-line bg-paper p-6 lg:block">
        <h2 className="mb-2 text-xl font-semibold">Your cart</h2>
        {panel}
      </aside>
      <Sheet title="Your cart" open={cartOpen} onClose={() => setCartOpen(false)}>{panel}</Sheet>
    </>
  );
}

const DIET_NAMES: Record<string, string> = { veg: "Veg", jain: "Jain", eggetarian: "Veg and egg", nonveg: "Everything" };
function ProfileChips({ profile, onEdit }: { profile: Profile; onEdit: () => void }) {
  const chips = [profile.city, ...(profile.allergens.length ? [`No ${profile.allergens.join(", ").replaceAll("_", " ")}`] : []),
    profile.budget ? `Up to ${rupees(profile.budget)}` : "No budget limit"];
  return (
    <button type="button" onClick={onEdit} className="flex min-h-11 w-full items-center gap-x-3 overflow-x-auto px-4 text-sm whitespace-nowrap hover:bg-sand sm:w-auto sm:rounded-xl">
      <span className="sr-only">Edit food profile: </span>
      <span className="flex items-center gap-1.5 font-semibold"><FoodMark type={profile.diet === "nonveg" ? "nonveg" : profile.diet === "eggetarian" ? "egg" : "veg"} />{DIET_NAMES[profile.diet]}</span>
      {chips.map((chip) => <span key={chip}>{chip}</span>)}
      <span className="ml-auto text-soft sm:ml-0"><EditIcon /></span>
    </button>
  );
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<"profile" | "account" | null>(null);
  const showError = useCallback((text: string) => setNotice({ text, bad: true }), []);

  const run = useCallback(async (work: () => Promise<unknown>, done = "", closesSheet = false) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
      setSession(await loadSession());
      if (closesSheet) setSheet(null); // after loading, so the old page is never usable in between
      if (done) setNotice({ text: done, bad: false });
    } catch (error) {
      showError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }, [showError]);
  // Every change of person or profile starts a new chat, because old suggestions may no longer fit.
  const change = (work: () => Promise<unknown>, done?: string) => void run(async () => { await work(); forgetChat(); }, done, true);
  useEffect(() => { void run(async () => {}); }, [run]);
  useEffect(() => {
    if (!notice || notice.bad) return;
    const timer = setTimeout(() => setNotice(null), 4_000);
    return () => clearTimeout(timer);
  }, [notice]);

  const profile = session?.profile ?? null;
  const problem = notice?.bad && <p role="alert" className="mt-3 text-bad">{notice.text}</p>; // also inside an open sheet, which covers the page
  return (
    <main className="mx-auto flex h-dvh max-w-[100rem] flex-col">
      <header className="border-b border-line sm:flex sm:items-center sm:gap-4 sm:px-4 lg:px-6">
        <div className="flex h-14 items-center gap-2 px-4 sm:px-0">
          <Mark /><h1 className="text-xl font-semibold">Twiggy Genie</h1>
          {session && <button type="button" className="btn ml-auto px-3 hover:bg-sand sm:hidden" onClick={() => setSheet("account")}>{profile ? "Account" : "Log in"}</button>}
        </div>
        {profile && <div className="border-t border-line sm:border-0"><ProfileChips profile={profile} onEdit={() => setSheet("profile")} /></div>}
        {session && <button type="button" className="btn ml-auto hidden px-3 hover:bg-sand sm:inline-flex" onClick={() => setSheet("account")}>{profile ? "Account" : "Log in"}</button>}
      </header>
      <p role="status" className={notice ? `px-4 py-2 font-semibold lg:px-6 ${notice.bad ? "bg-[#f8ddd6] text-bad" : "bg-wash"}` : "sr-only"}>{notice?.text}</p>
      <div className="flex min-h-0 flex-1">
        {!session && !notice && <p className="p-6 text-soft">Opening Genie…</p>}
        {profile && <Ordering key={JSON.stringify(profile)} onError={showError} />}
        {session && !profile && (
          <div className="flex-1 overflow-y-auto px-4 py-6 lg:px-6">
            <div className="max-w-[34rem]">
              <h2 className="text-2xl font-semibold">What can you eat?</h2>
              <p className="mt-1 mb-6 text-soft">Genie checks every dish against this. {session.signedIn ? "" : "No sign-up needed: you get a fresh demo with an empty cart. "}Orders are simulated and nothing is charged.</p>
              <ProfileForm profile={null} busy={busy} action="Start ordering"
                onSave={(input) => change(async () => { if (!session.signedIn) await startDemo(); await saveProfile(input); })} />
            </div>
          </div>
        )}
      </div>
      <Sheet title="Food profile" open={sheet === "profile"} onClose={() => setSheet(null)}>
        <ProfileForm profile={profile} busy={busy} action="Save profile" withAddress onSave={(input) => change(() => saveProfile(input), "Profile saved. Genie started a new chat with it.")} />
        {problem}
      </Sheet>
      <Sheet title="Account" open={sheet === "account"} onClose={() => setSheet(null)}>
        {session?.signedIn ? (
          <div className="space-y-4">
            <p>Your cart and orders belong to this account.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn btn-main" disabled={busy} onClick={() => change(signOut)}>Start a fresh demo</button>
              <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => change(signOut, "Logged out.")}>Log out</button>
            </div>
          </div>
        ) : <LoginForm busy={busy} onSubmit={(kind, email, password) => change(() => signIn(kind, email, password), kind === "signup" ? "Account created." : "Logged in.")} />}
        {problem}
      </Sheet>
    </main>
  );
}
