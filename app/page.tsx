"use client";
import { useEffect, useState, type SubmitEvent } from "react";

type Profile = { diet: string; allergens: string[]; city: string; budget: number | null; location_estimated: boolean };
type Session = { signedIn: boolean; profile: Profile | null };

const field = "mt-1 block w-full rounded-lg border border-stone-400 bg-white px-3 py-2";
const button = "rounded-lg bg-amber-700 px-4 py-2 font-medium text-white disabled:opacity-60";

async function send(method: string, path: string, body?: unknown) {
  const reply = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const data = await reply.json().catch(() => null);
  if (!reply.ok) throw new Error(data?.error?.message ?? "Request failed. Please try again.");
}

async function loadSession(): Promise<Session> {
  const reply = await fetch("/api/me");
  if (reply.status === 401) return { signedIn: false, profile: null };
  if (!reply.ok) throw new Error("Could not load your account. Please try again.");
  return { signedIn: true, profile: (await reply.json()).profile };
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>, done: string) {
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
  }
  useEffect(() => { void run(async () => {}, ""); }, []);

  function submitLogin(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    const signup = form.get("action") === "signup";
    void run(() => send("POST", signup ? "/api/auth/signup" : "/api/auth/login",
      { email: form.get("email"), password: form.get("password") }), signup ? "Account created." : "Logged in.");
  }

  function submitProfile(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => send("PUT", "/api/me", {
      diet: form.get("diet"), city: form.get("city"),
      allergens: String(form.get("allergens")).split(",").map((word) => word.trim()).filter(Boolean),
      budget: form.get("budget") ? Number(form.get("budget")) : null,
    }), "Profile saved.");
  }

  const profile = session?.profile;
  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <h1 className="text-3xl font-semibold">Twiggy Genie</h1>
      <p className="mt-2">Milestone 1: account and food profile. Ordering chat comes next.</p>
      <p role="status" className="my-4 min-h-6">{message}</p>
      {session && !session.signedIn && (
        <form onSubmit={submitLogin} className="space-y-4">
          <label className="block">Email<input className={field} name="email" type="email" autoComplete="email" required /></label>
          <label className="block">Password (12 or more characters)
            <input className={field} name="password" type="password" minLength={12} required /></label>
          <div className="flex gap-3">
            <button type="submit" className={button} name="action" value="login" disabled={busy}>Log in</button>
            <button type="submit" className={button} name="action" value="signup" disabled={busy}>Create account</button>
          </div>
        </form>
      )}
      {session?.signedIn && (
        <>
          <form key={JSON.stringify(profile)} onSubmit={submitProfile} className="space-y-4">
            <label className="block">Diet
              <select className={field} name="diet" defaultValue={profile?.diet ?? "veg"}>
                {["veg", "jain", "eggetarian", "nonveg"].map((diet) => <option key={diet}>{diet}</option>)}
              </select></label>
            <label className="block">City
              <select className={field} name="city" defaultValue={profile?.city ?? "Bengaluru"}>
                {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map((city) => <option key={city}>{city}</option>)}
              </select></label>
            <label className="block">Allergies, separated by commas
              <input className={field} name="allergens" defaultValue={profile?.allergens.join(", ")} /></label>
            <label className="block">Budget per order in ₹ (empty means no limit)
              <input className={field} name="budget" type="number" min={1} max={100000} defaultValue={profile?.budget ?? ""} /></label>
            {profile?.location_estimated && <p>Delivery times use the centre of {profile.city} as your location.</p>}
            <button type="submit" className={button} disabled={busy}>Save profile</button>
          </form>
          <button type="button" className="mt-6 underline" disabled={busy}
            onClick={() => void run(() => send("POST", "/api/auth/logout"), "Logged out.")}>Log out</button>
        </>
      )}
    </main>
  );
}
