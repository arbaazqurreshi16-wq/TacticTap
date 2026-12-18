"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { GameIcon } from "@/components/GameIcons";
import { useAuth } from "@/lib/auth";
import { GAMES, gameMeta } from "@/lib/games";
import { clearLocalHistory, listMatches } from "@/lib/history";
import type { GameId, MatchRecord } from "@/lib/types";
import { cx, formatDuration } from "@/lib/util";

const OUTCOME: Record<MatchRecord["outcome"], { label: string; cls: string }> = {
  win: { label: "Win", cls: "text-valid border-valid/50" },
  completed: { label: "Completed", cls: "text-valid border-valid/50" },
  loss: { label: "Loss", cls: "text-alert border-alert/50" },
  resigned: { label: "Resigned", cls: "text-alert border-alert/50" },
  draw: { label: "Draw", cls: "text-accent border-accent/50" },
  abandoned: { label: "Ended", cls: "text-muted border-line" },
};

export default function HistoryPage() {
  const { user, loading } = useAuth();
  const [rows, setRows] = useState<MatchRecord[] | null>(null);
  const [source, setSource] = useState<"supabase" | "local">("local");
  const [err, setErr] = useState<string | undefined>();
  const [filter, setFilter] = useState<GameId | "all">("all");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (loading) return;
    let alive = true;
    listMatches(user).then((r) => {
      if (!alive) return;
      setRows(r.rows);
      setSource(r.source);
      setErr(r.error);
    });
    return () => {
      alive = false;
    };
  }, [user, loading, reload]);

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.game === filter), [rows, filter]);
  const stats = useMemo(() => {
    const wins = shown.filter((r) => r.outcome === "win").length;
    const decided = shown.filter((r) => ["win", "loss", "resigned", "draw"].includes(r.outcome)).length;
    return { total: shown.length, wins, rate: decided ? Math.round((wins / decided) * 100) : 0, time: shown.reduce((s, r) => s + r.duration_sec, 0) };
  }, [shown]);

  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-4 pb-10 pt-5">
      <header className="mb-5 flex items-center gap-3">
        <Link href="/" className="tt-btn px-3" aria-label="Back">
          ←
        </Link>
        <div className="flex-1">
          <h1 className="text-xl font-black">Match History</h1>
          <p className="text-xs text-dim">
            {user ? `${user.name} · ` : ""}
            {source === "supabase" ? "Synced with your account" : "Stored on this device"}
          </p>
        </div>
      </header>

      {err && <p className="mb-3 rounded-xl border border-alert/50 bg-alert/10 p-3 text-xs text-alert">Could not reach Supabase ({err}). Showing local records.</p>}

      <div className="mb-4 grid grid-cols-4 gap-2 text-center">
        {[
          ["Matches", String(stats.total)],
          ["Wins", String(stats.wins)],
          ["Win rate", `${stats.rate}%`],
          ["Played", formatDuration(stats.time)],
        ].map(([k, v]) => (
          <div key={k} className="tt-card p-2">
            <p className="text-[10px] uppercase tracking-wider text-dim">{k}</p>
            <p className="font-mono text-sm font-bold">{v}</p>
          </div>
        ))}
      </div>

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {(["all", ...GAMES.map((g) => g.id)] as const).map((g) => (
          <button
            key={g}
            onClick={() => setFilter(g)}
            className={cx("shrink-0 rounded-full border px-3 py-1 text-xs font-semibold", filter === g ? "border-accent bg-accent text-bg" : "border-line text-muted")}
          >
            {g === "all" ? "All games" : gameMeta(g).name}
          </button>
        ))}
      </div>

      {rows === null ? (
        <p className="py-10 text-center text-sm text-dim">Loading…</p>
      ) : shown.length === 0 ? (
        <div className="tt-card p-8 text-center">
          <p className="font-semibold">No matches yet</p>
          <p className="mt-1 text-sm text-muted">Finished games are saved here automatically.</p>
          <Link href="/" className="tt-btn-primary mt-4">
            Play a game
          </Link>
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((r) => {
            const o = OUTCOME[r.outcome];
            return (
              <li key={r.id} className="tt-card flex items-center gap-3 p-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-bg">
                  <GameIcon id={r.game} className="h-7 w-7" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold">{gameMeta(r.game)?.name ?? r.game}</p>
                    <span className={cx("rounded-full border px-2 py-px text-[10px] font-bold", o.cls)}>{o.label}</span>
                  </div>
                  <p className="truncate text-xs text-muted">
                    {r.mode === "ai" ? `vs Computer · Level ${r.ai_level}` : r.mode === "local" ? "Pass & Play" : `Multiplayer${r.room_code ? ` · ${r.room_code}` : ""}`}
                    {r.winner ? ` · Winner: ${r.winner}` : ""}
                  </p>
                  <p className="text-[11px] text-dim">
                    {new Date(r.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {formatDuration(r.duration_sec)}
                    {r.moves != null ? ` · ${r.moves} moves` : ""}
                    {r.score ? ` · ${r.score}` : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {rows && rows.some((r) => r.user_id === null || r.user_id?.startsWith("local-")) && (
        <button
          className="mt-6 w-full text-center text-xs text-dim hover:text-alert"
          onClick={() => {
            if (confirm("Clear match history stored on this device?")) {
              clearLocalHistory();
              setReload((n) => n + 1);
            }
          }}
        >
          Clear device history
        </button>
      )}
    </div>
  );
}
