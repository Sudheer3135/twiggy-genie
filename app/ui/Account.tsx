"use client";
import type { SubmitEvent } from "react";
import { button, field, type Profile, send } from "./api.ts";

type Run = (work: () => Promise<unknown>, done: string) => Promise<void>;

export function LoginForm({ run, busy }: { run: Run; busy: boolean }) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    const signup = form.get("action") === "signup";
    void run(() => send("POST", signup ? "/api/auth/signup" : "/api/auth/login",
      { email: form.get("email"), password: form.get("password") }), signup ? "Account created." : "Logged in.");
  }
  return (
    <form onSubmit={submit} className="max-w-md space-y-4">
      <label className="block">Email<input className={field} name="email" type="email" autoComplete="email" required /></label>
      <label className="block">Password (12 or more characters)
        <input className={field} name="password" type="password" minLength={12} required /></label>
      <div className="flex gap-3">
        <button type="submit" className={button} name="action" value="login" disabled={busy}>Log in</button>
        <button type="submit" className={button} name="action" value="signup" disabled={busy}>Create account</button>
      </div>
    </form>
  );
}

export function ProfileForm({ profile, run, busy }: { profile: Profile | null; run: Run; busy: boolean }) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => send("PUT", "/api/me", {
      diet: form.get("diet"), city: form.get("city"),
      allergens: String(form.get("allergens")).split(",").map((word) => word.trim()).filter(Boolean),
      budget: form.get("budget") ? Number(form.get("budget")) : null,
    }), "Profile saved.");
  }
  return (
    <form key={JSON.stringify(profile)} onSubmit={submit} className="max-w-md space-y-4">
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
  );
}
