"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";

export function UserBadge() {
  const { user, loading, signOut } = useAuth();
  if (loading) return <span className="tt-chip">…</span>;
  if (!user)
    return (
      <Link href="/login" className="tt-btn px-3 py-2 text-xs">
        Sign in
      </Link>
    );
  return (
    <div className="flex items-center gap-2">
      <span className="tt-chip max-w-[9rem] truncate" title={user.email ?? user.name}>
        <span className={user.isGuest ? "text-dim" : "text-valid"}>●</span> {user.name}
      </span>
      <button className="text-xs text-dim hover:text-alert" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}
