"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase, supabaseEnabled } from "./supabase";
import { uid } from "./util";

export interface AppUser {
  id: string;
  email: string | null;
  name: string;
  isGuest: boolean;
  /** "supabase" when backed by a Supabase session, "local" for the offline guest fallback */
  source: "supabase" | "local";
}

interface AuthState {
  user: AppUser | null;
  loading: boolean;
  backend: "supabase" | "local";
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string) => Promise<string | null>;
  signInGuest: (name?: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  setDisplayName: (name: string) => void;
}

const AuthCtx = createContext<AuthState | null>(null);
const LOCAL_KEY = "tt-local-user";
const NAME_KEY = "tt-display-name";

function guestName() {
  return `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
}

function readLocalUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as AppUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const sb = getSupabase();

  useEffect(() => {
    const local = readLocalUser();
    if (!sb) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage once on mount
      setUser(local);
      setLoading(false);
      return;
    }
    const toUser = (u: { id: string; email?: string | null; is_anonymous?: boolean; user_metadata?: Record<string, unknown> } | null): AppUser | null => {
      if (!u) return local; // offline guest fallback still allowed with Supabase configured
      const stored = localStorage.getItem(NAME_KEY);
      const name = (u.user_metadata?.display_name as string) || stored || (u.email ? u.email.split("@")[0] : guestName());
      return { id: u.id, email: u.email ?? null, name, isGuest: Boolean(u.is_anonymous), source: "supabase" };
    };
    sb.auth.getSession().then(({ data }) => {
      setUser(toUser(data.session?.user ?? null));
      setLoading(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setUser(toUser(session?.user ?? null)));
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  const localGuest = useCallback((name?: string) => {
    const u: AppUser = { id: `local-${uid()}`, email: null, name: name?.trim() || guestName(), isGuest: true, source: "local" };
    localStorage.setItem(LOCAL_KEY, JSON.stringify(u));
    setUser(u);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      backend: supabaseEnabled ? "supabase" : "local",
      async signIn(email, password) {
        if (!sb) return "Email sign-in needs Supabase. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, or continue as a guest.";
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (!error) localStorage.removeItem(LOCAL_KEY);
        return error?.message ?? null;
      },
      async signUp(email, password) {
        if (!sb) return "Sign-up needs Supabase. Continue as a guest to play offline.";
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: email.split("@")[0] } } });
        if (error) return error.message;
        if (!data.session) return "Check your inbox to confirm your email, then sign in.";
        localStorage.removeItem(LOCAL_KEY);
        return null;
      },
      async signInGuest(name) {
        if (name?.trim()) localStorage.setItem(NAME_KEY, name.trim());
        if (sb) {
          const { error } = await sb.auth.signInAnonymously({ options: { data: { display_name: name?.trim() || guestName() } } });
          if (!error) return null;
          // Anonymous sign-ins disabled or offline: fall back to a local guest so play is never blocked.
        }
        localGuest(name);
        return null;
      },
      async signOut() {
        localStorage.removeItem(LOCAL_KEY);
        if (sb) await sb.auth.signOut();
        setUser(null);
      },
      setDisplayName(name) {
        if (!user || !name.trim()) return;
        localStorage.setItem(NAME_KEY, name.trim());
        const next = { ...user, name: name.trim() };
        if (user.source === "local") localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
        else sb?.auth.updateUser({ data: { display_name: name.trim() } });
        setUser(next);
      },
    }),
    [user, loading, sb, localGuest],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
