"use client";

import Link from "next/link";
import { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ErrorInfo, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { gameMeta } from "@/lib/games";
import { autosave as persistAutosave, clearSave, loadSave, saveMatch } from "@/lib/history";
import type { NetLink } from "@/lib/multiplayer/net";
import { isMuted, onMuteChange, play, setMuted, type SoundName } from "@/lib/sound";
import type { AiLevel, GameId, MatchConfig, MatchRecord, MatchResult, PlayMode, SavedGame } from "@/lib/types";
import { cx, formatDuration, randomSeed } from "@/lib/util";

/* ------------------------------------------------------------------ */
/* Context exposed to games                                             */
/* ------------------------------------------------------------------ */

export interface ShellApi {
  game: GameId;
  config: MatchConfig;
  /** true while paused: games must freeze timers, AI and input */
  paused: boolean;
  ended: boolean;
  /** saved state to restore, if the player chose "Resume saved match" */
  resumeState: unknown | null;
  net: NetLink | null;
  sound: (name: SoundName, intensity?: number) => void;
  /** call once when the game reaches a natural end */
  finish: (result: MatchResult) => void;
  /** persist in-progress state (localStorage, plus Supabase when signed in) */
  autosave: (state: unknown) => void;
  /** provide a summary used when the match is resigned / ended early */
  setSummary: (fn: (reason: "resign" | "end") => MatchResult) => void;
  /** elapsed active play time in ms (excludes pauses) */
  getElapsedMs: () => number;
  playerName: string;
}

const ShellCtx = createContext<ShellApi | null>(null);
export function useShell() {
  const c = useContext(ShellCtx);
  if (!c) throw new Error("useShell must be used inside GameShell");
  return c;
}

/** Re-renders every `ms` while active and returns elapsed play time. */
export function useShellClock(ms = 1000) {
  const { getElapsedMs, paused, ended } = useShell();
  const [, tick] = useState(0);
  useEffect(() => {
    if (paused || ended) return;
    const id = setInterval(() => tick((t) => t + 1), ms);
    return () => clearInterval(id);
  }, [paused, ended, ms]);
  return getElapsedMs();
}

/** Countdown that freezes while the shell is paused. Restarts whenever `resetKey` changes. */
export function useCountdown(seconds: number, resetKey: unknown, onExpire: () => void, active = true) {
  const { paused, ended } = useShell();
  const [left, setLeft] = useState(seconds);
  const cb = useRef(onExpire);
  useEffect(() => {
    cb.current = onExpire;
  });
  const [prevKey, setPrevKey] = useState(resetKey);
  if (prevKey !== resetKey) {
    setPrevKey(resetKey);
    setLeft(seconds);
  }
  useEffect(() => {
    if (paused || ended || !active || seconds <= 0) return;
    const id = setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          setTimeout(() => cb.current(), 0);
          return seconds;
        }
        return l - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [paused, ended, active, seconds, resetKey]);
  return left;
}

/* ------------------------------------------------------------------ */
/* Online binding (provided by /multiplayer)                            */
/* ------------------------------------------------------------------ */

export interface OnlineBinding {
  net: NetLink;
  config: MatchConfig;
  isHost: boolean;
  paused: boolean;
  /** increments when the host ends the match */
  endSignal: number;
  setPaused: (p: boolean) => void;
  endMatch: () => void;
  rematch: () => void;
  leave: () => void;
}

/* ------------------------------------------------------------------ */
/* Shell                                                                */
/* ------------------------------------------------------------------ */

export interface GameShellProps {
  game: GameId;
  rules: ReactNode;
  /** extra setup controls (e.g. Cipher Grid role) */
  setupExtras?: (cfg: MatchConfig, set: (patch: Partial<MatchConfig>) => void) => ReactNode;
  /** mode labels can be tuned per game */
  defaultPlayers?: number;
  online?: OnlineBinding;
  /** the game; it reads match state through useShell() */
  children: ReactNode;
}

type Phase = "setup" | "playing" | "ended";

const LEVEL_NAMES = ["", "Novice", "Casual", "Club", "Expert", "Master"];

export default function GameShell({ game, rules, setupExtras, defaultPlayers, online, children }: GameShellProps) {
  const meta = gameMeta(game);
  const { user } = useAuth();
  const [phase, setPhase] = useState<Phase>(online ? "playing" : "setup");
  const [config, setConfig] = useState<MatchConfig>(
    online?.config ?? { mode: "ai", aiLevel: 3, players: defaultPlayers ?? meta.playerOptions[0], seed: 0 },
  );
  const [matchKey, setMatchKey] = useState(0);
  const [localPaused, setLocalPaused] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [result, setResult] = useState<MatchRecord | null>(null);
  const [saved, setSaved] = useState<SavedGame | null>(null);
  const [resumeState, setResumeState] = useState<unknown | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);

  const paused = online ? online.paused : localPaused;
  const ended = phase === "ended";

  // play clock: accumulated ms + running segment
  const clock = useRef({ acc: 0, since: 0 as number | null });
  const getElapsedMs = useCallback(() => {
    const c = clock.current;
    return c.acc + (c.since ? Date.now() - c.since : 0);
  }, []);
  useEffect(() => {
    const c = clock.current;
    const running = phase === "playing" && !paused;
    if (running && !c.since) c.since = Date.now();
    if (!running && c.since) {
      c.acc += Date.now() - c.since;
      c.since = null;
    }
  }, [phase, paused]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync with module-level mute store
    setMutedState(isMuted());
    return onMuteChange(setMutedState);
  }, []);

  // offer to resume an in-progress save
  useEffect(() => {
    if (online || phase !== "setup") return;
    let alive = true;
    loadSave(user, game).then((s) => alive && setSaved(s));
    return () => {
      alive = false;
    };
  }, [user, game, online, phase]);

  const summaryRef = useRef<(reason: "resign" | "end") => MatchResult>(() => ({ outcome: "abandoned" }));
  const finishedRef = useRef(false);
  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  });

  const finish = useCallback(
    (res: MatchResult) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const cfg = configRef.current;
      const c = clock.current;
      if (c.since) {
        c.acc += Date.now() - c.since;
        c.since = null;
      }
      setPhase("ended");
      setLocalPaused(false);
      play(res.outcome === "win" || res.outcome === "completed" ? "win" : res.outcome === "draw" ? "pause" : "lose");
      clearSave(user, game);
      const rec: Omit<MatchRecord, "id" | "user_id" | "created_at"> = {
        game,
        mode: cfg.mode,
        ai_level: cfg.mode === "ai" ? cfg.aiLevel : null,
        outcome: res.outcome,
        winner: res.winner ?? null,
        duration_sec: Math.round(c.acc / 1000),
        moves: res.moves ?? null,
        score: res.score ?? null,
        details: res.details ?? null,
        room_code: online?.net.roomCode ?? null,
      };
      saveMatch(user, rec).then((r) => {
        setResult(r);
        setSaveNote(user?.source === "supabase" ? "Saved to your account" : "Saved on this device");
      });
      setResult({ ...rec, id: "pending", user_id: user?.id ?? null, created_at: new Date().toISOString() });
    },
    [user, game, online],
  );

  // host ended an online match
  const lastEnd = useRef(online?.endSignal ?? 0);
  useEffect(() => {
    if (!online || online.endSignal === lastEnd.current) return;
    lastEnd.current = online.endSignal;
    finish(summaryRef.current("end"));
  }, [online, finish]);

  const start = (resume: SavedGame | null) => {
    finishedRef.current = false;
    clock.current = { acc: resume?.elapsedMs ?? 0, since: null };
    if (resume) setConfig(resume.config);
    else setConfig((c) => ({ ...c, seed: randomSeed() }));
    setResumeState(resume?.state ?? null);
    setResult(null);
    setSaveNote(null);
    setLocalPaused(false);
    setMatchKey((k) => k + 1);
    setPhase("playing");
    play("start");
  };

  const api = useMemo<ShellApi>(
    () => ({
      game,
      config,
      paused,
      ended,
      resumeState,
      net: online?.net ?? null,
      sound: (n, i) => play(n, i),
      finish,
      autosave: (state) => {
        if (online || finishedRef.current) return;
        persistAutosave(user, { game, config: configRef.current, state, elapsedMs: getElapsedMs(), updatedAt: new Date().toISOString() });
      },
      setSummary: (fn) => {
        summaryRef.current = fn;
      },
      getElapsedMs,
      playerName: user?.name ?? "You",
    }),
    [game, config, paused, ended, resumeState, online, finish, user, getElapsedMs],
  );

  const togglePause = () => {
    if (online) {
      if (online.isHost) online.setPaused(!online.paused);
      return;
    }
    setLocalPaused((p) => !p);
    play("pause");
  };

  const confirmEndNow = () => {
    setConfirmEnd(false);
    if (online) {
      if (online.isHost) online.endMatch();
      return;
    }
    finish(summaryRef.current(config.mode === "ai" ? "resign" : "end"));
  };

  const modeLabel = (m: PlayMode, lvl: number) => (m === "ai" ? `vs Computer · L${lvl} ${LEVEL_NAMES[lvl]}` : m === "local" ? "Pass & Play" : `Online · ${online?.net.roomCode}`);
  const canControl = !online || online.isHost;

  return (
    <ShellCtx.Provider value={api}>
      <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-3 pb-6 pt-3 sm:px-4">
        {/* top bar */}
        <header className="mb-3 flex items-center gap-2">
          {online ? (
            <button className="tt-btn px-3" onClick={online.leave} aria-label="Leave room">
              ←
            </button>
          ) : (
            <Link href="/" className="tt-btn px-3" aria-label="Back to hub">
              ←
            </Link>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold leading-tight">{meta.name}</h1>
            <p className="truncate text-xs text-muted">{phase === "setup" ? "Choose a mode" : modeLabel(config.mode, config.aiLevel)}</p>
          </div>
          {phase === "playing" && <ClockChip getElapsedMs={getElapsedMs} paused={paused} />}
          <button className="tt-btn px-3" onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"}>
            {muted ? <IconMute /> : <IconSound />}
          </button>
          <button className="tt-btn px-3" onClick={() => setRulesOpen(true)} aria-label="Rules" title="Rules">
            ?
          </button>
        </header>

        {phase === "playing" && (
          <div className="mb-3 flex gap-2">
            <button className="tt-btn flex-1" onClick={togglePause} disabled={!canControl} title={canControl ? "" : "Only the host can pause"}>
              {paused ? "▶ Resume" : "❚❚ Pause"}
            </button>
            <button className="tt-btn-danger flex-1" onClick={() => setConfirmEnd(true)} disabled={!canControl} title={canControl ? "" : "Only the host can end"}>
              {config.mode === "ai" ? "Resign" : "End Game"}
            </button>
          </div>
        )}

        <main className="relative flex-1">
          {phase !== "setup" && (
            <div key={matchKey} className={cx("relative", paused && "pointer-events-none select-none")} aria-hidden={paused}>
              <GameErrorBoundary onBack={() => setPhase("setup")}>{children}</GameErrorBoundary>
            </div>
          )}

          {paused && phase === "playing" && (
            <div className="absolute inset-0 z-30 flex items-start justify-center rounded-2xl bg-bg/80 pt-24 backdrop-blur-sm">
              <div className="tt-card tt-pop w-72 p-5 text-center">
                <p className="text-lg font-bold">Paused</p>
                <p className="mt-1 text-sm text-muted">Timers and the board are frozen.</p>
                {canControl ? (
                  <button className="tt-btn-primary mt-4 w-full" onClick={togglePause}>
                    Resume
                  </button>
                ) : (
                  <p className="mt-4 text-xs text-dim">Waiting for the host to resume…</p>
                )}
              </div>
            </div>
          )}

          {phase === "setup" && (
            <SetupPanel
              game={game}
              config={config}
              setConfig={(p) => setConfig((c) => ({ ...c, ...p }))}
              extras={setupExtras}
              saved={saved}
              onStart={() => start(null)}
              onResume={() => saved && start(saved)}
              onDiscard={() => {
                clearSave(user, game);
                setSaved(null);
              }}
            />
          )}
        </main>
      </div>

      {/* end / resign confirm */}
      {confirmEnd && (
        <Modal onClose={() => setConfirmEnd(false)}>
          <h2 className="text-lg font-bold">{config.mode === "ai" ? "Resign this match?" : "End this match?"}</h2>
          <p className="mt-1 text-sm text-muted">
            {config.mode === "ai" ? "It will be recorded as a loss in your history." : "The match is scored as it stands and saved to history."}
          </p>
          <div className="mt-5 flex gap-2">
            <button className="tt-btn flex-1" onClick={() => setConfirmEnd(false)}>
              Keep playing
            </button>
            <button className="tt-btn-danger flex-1" onClick={confirmEndNow}>
              {config.mode === "ai" ? "Resign" : "End Game"}
            </button>
          </div>
        </Modal>
      )}

      {/* result */}
      {ended && result && (
        <Modal>
          <ResultCard rec={result} note={saveNote} />
          <div className="mt-5 grid grid-cols-2 gap-2">
            {online ? (
              online.isHost ? (
                <button className="tt-btn-primary col-span-2" onClick={online.rematch}>
                  Rematch
                </button>
              ) : (
                <p className="col-span-2 text-center text-xs text-muted">Waiting for the host to start a rematch…</p>
              )
            ) : (
              <>
                <button className="tt-btn-primary col-span-2" onClick={() => start(null)}>
                  Rematch
                </button>
                <button className="tt-btn" onClick={() => setPhase("setup")}>
                  Change mode
                </button>
              </>
            )}
            {online ? (
              <button className="tt-btn col-span-2" onClick={online.leave}>
                Leave room
              </button>
            ) : (
              <Link href="/history" className="tt-btn">
                History
              </Link>
            )}
          </div>
        </Modal>
      )}

      {/* rules drawer */}
      <div className={cx("fixed inset-0 z-40 transition-[visibility] duration-200", rulesOpen ? "pointer-events-auto visible" : "pointer-events-none invisible")} aria-hidden={!rulesOpen}>
        <div className={cx("absolute inset-0 bg-black/60 transition-opacity", rulesOpen ? "opacity-100" : "opacity-0")} onClick={() => setRulesOpen(false)} />
        <aside
          className={cx(
            "absolute bottom-0 right-0 top-0 flex w-full max-w-md flex-col border-l border-line bg-surface transition-transform duration-200",
            rulesOpen ? "translate-x-0" : "translate-x-full",
          )}
        >
          <div className="flex items-center justify-between border-b border-line p-4">
            <h2 className="font-bold">{meta.name} rules</h2>
            <button className="tt-btn px-3" onClick={() => setRulesOpen(false)} aria-label="Close rules">
              ✕
            </button>
          </div>
          <div className="tt-rules flex-1 overflow-y-auto p-4 text-sm leading-relaxed text-muted [&_b]:text-ink [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-semibold [&_h3]:text-ink [&_li]:mb-1 [&_ul]:list-disc [&_ul]:pl-5">
            {rules}
          </div>
        </aside>
      </div>
    </ShellCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */

function SetupPanel({
  game,
  config,
  setConfig,
  extras,
  saved,
  onStart,
  onResume,
  onDiscard,
}: {
  game: GameId;
  config: MatchConfig;
  setConfig: (p: Partial<MatchConfig>) => void;
  extras?: GameShellProps["setupExtras"];
  saved: SavedGame | null;
  onStart: () => void;
  onResume: () => void;
  onDiscard: () => void;
}) {
  const meta = gameMeta(game);
  const ready = useHydrated();
  return (
    <div className="tt-card tt-pop space-y-5 p-4 sm:p-6">
      {saved && (
        <div className="rounded-xl border border-accent/50 bg-accent/5 p-3">
          <p className="text-sm font-semibold">Unfinished match found</p>
          <p className="text-xs text-muted">
            {saved.config.mode === "ai" ? `vs Computer L${saved.config.aiLevel}` : "Pass & Play"} · {formatDuration(saved.elapsedMs / 1000)} played ·{" "}
            {new Date(saved.updatedAt).toLocaleString()}
          </p>
          <div className="mt-2 flex gap-2">
            <button className="tt-btn-primary flex-1" onClick={onResume}>
              Resume
            </button>
            <button className="tt-btn" onClick={onDiscard}>
              Discard
            </button>
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Mode</p>
        <div className="grid grid-cols-2 gap-2">
          {(["ai", "local"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setConfig({ mode: m })}
              className={cx("rounded-xl border p-3 text-left transition", config.mode === m ? "border-accent bg-accent/10" : "border-line bg-bg hover:border-dim")}
            >
              <p className="text-sm font-bold">{m === "ai" ? "Single Player" : "Pass & Play"}</p>
              <p className="text-xs text-muted">{m === "ai" ? "vs Computer" : "Share one device"}</p>
            </button>
          ))}
        </div>
        <Link href="/multiplayer" className="mt-2 block text-center text-xs text-valid underline-offset-2 hover:underline">
          Play online with a room code →
        </Link>
      </div>

      {config.mode === "ai" && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Computer level</p>
          <div className="grid grid-cols-5 gap-1.5">
            {([1, 2, 3, 4, 5] as AiLevel[]).map((l) => (
              <button
                key={l}
                onClick={() => setConfig({ aiLevel: l })}
                className={cx("rounded-xl border py-2 text-center transition", config.aiLevel === l ? "border-accent bg-accent text-bg" : "border-line bg-bg hover:border-dim")}
              >
                <span className="block text-base font-bold">{l}</span>
                <span className={cx("block text-[10px]", config.aiLevel === l ? "text-bg/80" : "text-dim")}>{LEVEL_NAMES[l]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {meta.playerOptions.length > 1 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Players</p>
          <div className="flex gap-2">
            {meta.playerOptions.map((n) => (
              <button
                key={n}
                onClick={() => setConfig({ players: n })}
                className={cx("flex-1 rounded-xl border py-2 text-sm font-bold transition", config.players === n ? "border-valid text-valid" : "border-line bg-bg hover:border-dim")}
              >
                {n}
              </button>
            ))}
          </div>
          {config.mode === "ai" && <p className="mt-1 text-xs text-dim">You play seat 1, the computer plays the rest.</p>}
        </div>
      )}

      {extras?.(config, setConfig)}

      <button className="tt-btn-primary w-full py-3 text-base" onClick={onStart} disabled={!ready} aria-busy={!ready}>
        {ready ? "Start Game" : "Loading…"}
      </button>
    </div>
  );
}

/**
 * The setup screen is prerendered, so on a slow phone its buttons are visible before React has
 * attached any click handlers; taps in that window are silently lost. This is false on the server
 * and during hydration, and true once the page is interactive.
 */
const noopSubscribe = () => () => undefined;
function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Shows a readable error instead of a blank screen if a game fails to load or crashes. */
class GameErrorBoundary extends Component<{ children: ReactNode; onBack: () => void }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[TacticTap] game crashed", error, info.componentStack);
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = /chunk|dynamically imported module|Loading CSS/i.test(error.message);
    return (
      <div className="tt-card p-5 text-center" role="alert">
        <p className="text-lg font-bold">{chunk ? "The game didn’t finish loading" : "Something went wrong"}</p>
        <p className="mt-1 text-sm text-muted">
          {chunk ? "The app was probably updated. Reload to get the latest version." : "The match couldn’t start on this device."}
        </p>
        <p className="mt-2 break-words font-mono text-[11px] text-dim">{error.message}</p>
        <div className="mt-4 flex gap-2">
          <button className="tt-btn-primary flex-1" onClick={() => window.location.reload()}>
            Reload
          </button>
          <button
            className="tt-btn flex-1"
            onClick={() => {
              this.setState({ error: null });
              this.props.onBack();
            }}
          >
            Back to setup
          </button>
        </div>
      </div>
    );
  }
}

function ClockChip({ getElapsedMs, paused }: { getElapsedMs: () => number; paused: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => tick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [paused]);
  return <span className={cx("tt-chip font-mono tabular-nums", paused && "text-accent")}>{formatDuration(getElapsedMs() / 1000)}</span>;
}

function ResultCard({ rec, note }: { rec: MatchRecord; note: string | null }) {
  const good = rec.outcome === "win" || rec.outcome === "completed";
  const title = { win: "Victory", loss: "Defeat", draw: "Draw", resigned: "Resigned", completed: "Match complete", abandoned: "Match ended" }[rec.outcome];
  return (
    <div className="text-center">
      <p className={cx("text-2xl font-black", good ? "text-valid" : rec.outcome === "draw" ? "text-accent" : "text-alert")}>{title}</p>
      {rec.winner && <p className="mt-1 text-sm text-muted">Winner: {rec.winner}</p>}
      <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
        <Stat label="Time" value={formatDuration(rec.duration_sec)} />
        <Stat label="Moves" value={rec.moves != null ? String(rec.moves) : "–"} />
        <Stat label="Score" value={rec.score ?? "–"} />
      </div>
      {note && <p className="mt-3 text-xs text-dim">{note}</p>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-bg p-2">
      <p className="text-dim">{label}</p>
      <p className="truncate font-mono text-sm font-bold text-ink">{value}</p>
    </div>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center" onClick={onClose}>
      <div className="tt-card tt-pop w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

const IconSound = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
  </svg>
);
const IconMute = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <path d="m22 9-6 6M16 9l6 6" />
  </svg>
);
