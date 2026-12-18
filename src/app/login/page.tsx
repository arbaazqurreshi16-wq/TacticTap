"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { cx } from "@/lib/util";

export default function LoginPage() {
  const { user, backend, signIn, signUp, signInGuest, signOut, setDisplayName } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [guest, setGuest] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState("");

  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setMsg(null);
    const err = await fn();
    setBusy(false);
    if (err) setMsg(err);
    else router.push("/");
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <Link href="/" className="mb-6 text-sm text-dim hover:text-ink">
        ← Back to hub
      </Link>
      <h1 className="text-2xl font-black">Sign in to TacticTap</h1>
      <p className="mt-1 text-sm text-muted">Your match history follows your account. Guests can play right away.</p>

      {backend === "local" && (
        <p className="mt-4 rounded-xl border border-accent/40 bg-accent/5 p-3 text-xs text-muted">
          <b className="text-accent">Local mode.</b> Supabase is not configured, so accounts and history are stored on this device only. Add{" "}
          <code className="text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable email
          accounts and online play across devices.
        </p>
      )}

      {user && (
        <div className="tt-card mt-5 space-y-3 p-4">
          <p className="text-sm">
            Signed in as <b>{user.name}</b> {user.isGuest && <span className="tt-chip ml-1">guest</span>}
          </p>
          <div className="flex gap-2">
            <input className="tt-input" placeholder="Change display name" value={rename} onChange={(e) => setRename(e.target.value)} maxLength={20} />
            <button className="tt-btn" onClick={() => (setDisplayName(rename), setRename(""))} disabled={!rename.trim()}>
              Save
            </button>
          </div>
          <button className="tt-btn-danger w-full" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      )}

      <div className="tt-card mt-5 p-4">
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-bg p-1">
          {(["in", "up"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cx("rounded-lg py-2 text-sm font-semibold", tab === t ? "bg-surface-2 text-ink" : "text-dim")}>
              {t === "in" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => (tab === "in" ? signIn(email, password) : signUp(email, password)));
          }}
        >
          <input className="tt-input" type="email" required placeholder="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input
            className="tt-input"
            type="password"
            required
            minLength={6}
            placeholder="Password (6+ characters)"
            autoComplete={tab === "in" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="tt-btn-primary w-full" disabled={busy}>
            {busy ? "Please wait…" : tab === "in" ? "Sign in" : "Create account"}
          </button>
        </form>
      </div>

      <div className="my-5 flex items-center gap-3 text-xs text-dim">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>

      <div className="tt-card space-y-3 p-4">
        <input className="tt-input" placeholder="Guest name (optional)" value={guest} onChange={(e) => setGuest(e.target.value)} maxLength={20} />
        <button className="tt-btn w-full" disabled={busy} onClick={() => void run(() => signInGuest(guest))}>
          Continue as guest
        </button>
      </div>

      {msg && <p className="mt-4 rounded-xl border border-alert/50 bg-alert/10 p-3 text-sm text-alert">{msg}</p>}
    </div>
  );
}
