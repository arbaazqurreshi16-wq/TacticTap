"use client";

import type { AppUser } from "./auth";
import { getSupabase } from "./supabase";
import type { GameId, MatchRecord, SavedGame } from "./types";
import { uid } from "./util";

const HISTORY_KEY = "tt-history";
const PENDING_KEY = "tt-history-pending";
const saveKey = (game: GameId, userId: string | null) => `tt-save:${userId ?? "anon"}:${game}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const writeJson = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked: ignore */
  }
};

const isRemote = (user: AppUser | null) => Boolean(user && user.source === "supabase" && getSupabase());

/** Persist a finished match to Supabase, or localStorage when unauthenticated/offline. */
export async function saveMatch(user: AppUser | null, rec: Omit<MatchRecord, "id" | "user_id" | "created_at">): Promise<MatchRecord> {
  const full: MatchRecord = { ...rec, id: uid(), user_id: user?.id ?? null, created_at: new Date().toISOString() };
  if (isRemote(user)) {
    const { error } = await getSupabase()!.from("matches").insert(full);
    if (!error) return full;
    // offline or table missing: queue locally and retry later
    writeJson(PENDING_KEY, [...readJson<MatchRecord[]>(PENDING_KEY, []), full]);
  }
  const list = readJson<MatchRecord[]>(HISTORY_KEY, []);
  list.unshift(full);
  writeJson(HISTORY_KEY, list.slice(0, 500));
  return full;
}

/** Retry queued Supabase inserts (called when history loads or the app regains connectivity). */
export async function flushPending(user: AppUser | null) {
  if (!isRemote(user)) return;
  const pending = readJson<MatchRecord[]>(PENDING_KEY, []).filter((r) => r.user_id === user!.id);
  if (!pending.length) return;
  const { error } = await getSupabase()!.from("matches").upsert(pending);
  if (!error) {
    writeJson(PENDING_KEY, readJson<MatchRecord[]>(PENDING_KEY, []).filter((r) => r.user_id !== user!.id));
    const ids = new Set(pending.map((p) => p.id));
    writeJson(HISTORY_KEY, readJson<MatchRecord[]>(HISTORY_KEY, []).filter((r) => !ids.has(r.id)));
  }
}

export async function listMatches(user: AppUser | null): Promise<{ rows: MatchRecord[]; source: "supabase" | "local"; error?: string }> {
  const local = readJson<MatchRecord[]>(HISTORY_KEY, []).filter((r) => !user || r.user_id === user.id || r.user_id === null);
  if (isRemote(user)) {
    await flushPending(user);
    const { data, error } = await getSupabase()!
      .from("matches")
      .select("*")
      .eq("user_id", user!.id)
      .order("created_at", { ascending: false })
      .limit(300);
    if (!error && data) {
      const merged = [...(data as MatchRecord[]), ...local].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return { rows: merged, source: "supabase" };
    }
    return { rows: local, source: "local", error: error?.message };
  }
  return { rows: local, source: "local" };
}

export function clearLocalHistory() {
  localStorage.removeItem(HISTORY_KEY);
}

/* ---------- in-progress auto-save ---------- */

let remoteTimer: ReturnType<typeof setTimeout> | null = null;

export function autosave(user: AppUser | null, save: SavedGame) {
  writeJson(saveKey(save.game, user?.id ?? null), save);
  if (isRemote(user)) {
    if (remoteTimer) clearTimeout(remoteTimer);
    remoteTimer = setTimeout(() => {
      getSupabase()!
        .from("saved_games")
        .upsert({ user_id: user!.id, game: save.game, payload: save, updated_at: save.updatedAt })
        .then(() => undefined);
    }, 1500);
  }
}

export async function loadSave(user: AppUser | null, game: GameId): Promise<SavedGame | null> {
  const local = readJson<SavedGame | null>(saveKey(game, user?.id ?? null), null);
  if (isRemote(user)) {
    const { data } = await getSupabase()!.from("saved_games").select("payload").eq("user_id", user!.id).eq("game", game).maybeSingle();
    const remote = (data?.payload as SavedGame | undefined) ?? null;
    if (remote && (!local || remote.updatedAt > local.updatedAt)) return remote;
  }
  return local;
}

export function clearSave(user: AppUser | null, game: GameId) {
  localStorage.removeItem(saveKey(game, user?.id ?? null));
  if (remoteTimer) clearTimeout(remoteTimer);
  if (isRemote(user)) getSupabase()!.from("saved_games").delete().eq("user_id", user!.id).eq("game", game).then(() => undefined);
}
