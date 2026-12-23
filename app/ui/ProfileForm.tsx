"use client";
import type { SubmitEvent } from "react";
import { ALLERGENS } from "@/src/policy/policy.ts";
import type { Profile, ProfileInput } from "./api.ts";

const DIETS = [["veg", "Veg"], ["jain", "Jain"], ["eggetarian", "Veg and egg"], ["nonveg", "Everything"]] as const;
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const pill = "flex min-h-11 items-center rounded-full border border-[#a8957a] bg-paper px-4 has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";

export function ProfileForm({ profile, busy, action, withAddress = false, onSave }: {
  profile: Profile | null; busy: boolean; action: string; withAddress?: boolean; onSave: (profile: ProfileInput) => void;
}) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({
      diet: String(form.get("diet")), city: String(form.get("city")), allergens: form.getAll("allergens").map(String),
      budget: form.get("budget") ? Number(form.get("budget")) : null,
      ...(withAddress && { address: String(form.get("address")) }),
    });
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className="mb-2 font-semibold">I eat</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map(([value, label]) => (
            <label key={value} className={pill}><input className="sr-only" type="radio" name="diet" value={value} defaultChecked={value === (profile?.diet ?? "veg")} />{label}</label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">I must avoid</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((value) => (
            <label key={value} className={pill}><input className="sr-only" type="checkbox" name="allergens" value={value} defaultChecked={profile?.allergens.includes(value)} />
              <span className="capitalize">{value.replace("_", " ")}</span></label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="mb-1 block font-semibold">City</span>
          <select className="field" name="city" defaultValue={profile?.city ?? "Bengaluru"}>{CITIES.map((city) => <option key={city}>{city}</option>)}</select></label>
        <label><span className="mb-1 block font-semibold">Budget per order (₹)</span>
          <input className="field" name="budget" type="number" inputMode="numeric" min={1} max={100000} placeholder="No limit" defaultValue={profile ? profile.budget ?? "" : 500} /></label>
      </div>
      {withAddress && (
        <label className="block"><span className="mb-1 block font-semibold">Delivery address</span>
          <input className="field" name="address" autoComplete="street-address" maxLength={300} defaultValue={profile?.address} />
          <span className="mt-1 block text-sm text-soft">Never sent to the AI. Delivery times are measured from the city centre.</span></label>
      )}
      <button type="submit" className="btn btn-main w-full sm:w-auto" disabled={busy}>{busy ? "Saving…" : action}</button>
    </form>
  );
}
