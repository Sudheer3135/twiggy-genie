"use client";
import type { SubmitEvent } from "react";

export function LoginForm({ busy, onSubmit }: { busy: boolean; onSubmit: (kind: "login" | "signup", email: string, password: string) => void }) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    onSubmit(form.get("action") === "signup" ? "signup" : "login", String(form.get("email")), String(form.get("password")));
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block"><span className="mb-1 block font-semibold">Email</span>
        <input className="field" name="email" type="email" autoComplete="email" required /></label>
      <label className="block"><span className="mb-1 block font-semibold">Password</span>
        <input className="field" name="password" type="password" autoComplete="current-password" minLength={12} required />
        <span className="mt-1 block text-sm text-soft">12 or more characters</span></label>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-main" name="action" value="login" disabled={busy}>Log in</button>
        <button type="submit" className="btn btn-quiet" name="action" value="signup" disabled={busy}>Create account</button>
      </div>
    </form>
  );
}
