"use client";

import { useEffect, useMemo, useState } from "react";
import { useCountdown, useShell } from "@/components/GameShell";
import { useSyncedState } from "@/lib/multiplayer/net";
import type { MatchResult } from "@/lib/types";
import { cx } from "@/lib/util";
import { TEAM_NAME, aiClue, aiGuess, endTurn, giveClue, guess, newBoard, other, remaining, validateClue, type CipherState, type Role, type Team } from "./engine";

const TURN_SECONDS = 90;
const AI_GUESSER_LEVEL = 4;

const ROLE_STYLE: Record<Role, { card: string; text: string; mark: string }> = {
  a: { card: "border-accent bg-accent text-bg", text: "text-bg", mark: "border-accent" },
  b: { card: "border-valid bg-valid text-bg", text: "text-bg", mark: "border-valid" },
  n: { card: "border-line bg-board-dark-2 text-dim", text: "text-dim", mark: "border-dim" },
  x: { card: "border-alert bg-alert text-ink", text: "text-ink", mark: "border-alert" },
};

export default function CipherGame() {
  const shell = useShell();
  const { config, net, paused, ended } = shell;
  const mode = config.mode;
  const variant = config.variant === "spymaster" ? "spymaster" : "guesser";
  const seats = net?.seats.length ?? 0;

  const spymasterSeat = (t: Team) => (t === "a" ? 0 : 1);
  const guesserSeat = (t: Team): number | null => {
    const s = t === "a" ? 2 : 3;
    return seats > s ? s : null;
  };

  const [state, commit, myTurn] = useSyncedState<CipherState>(() => (shell.resumeState as CipherState) ?? newBoard(config.seed), {
    net,
    turnOf: (s) => (s.phase === "over" ? -1 : s.phase === "clue" ? spymasterSeat(s.turn) : (guesserSeat(s.turn) ?? spymasterSeat(s.turn))),
    validate: (prev, next) =>
      next.words.join() === prev.words.join() && next.key.join() === prev.key.join() && next.revealed.every((r, i) => r || !prev.revealed[i]) && next.revealed.filter((r, i) => r && !prev.revealed[i]).length <= 1,
    onRemote: (prev, next) => {
      const flipped = next.revealed.findIndex((r, i) => r && !prev.revealed[i]);
      if (flipped >= 0) shell.sound(next.key[flipped] === "x" ? "foul" : next.key[flipped] === prev.turn ? "coin" : "tap");
      else if (next.clue && !prev.clue) shell.sound("start");
    },
  });

  const t = state.turn;
  // who does what on this device
  const humanClue = (team: Team) => (mode === "ai" ? team === "a" && variant === "spymaster" : mode === "local" ? true : net!.mySeat === spymasterSeat(team));
  const humanGuess = (team: Team) => (mode === "ai" ? team === "a" && variant === "guesser" : mode === "local" ? true : net!.mySeat === guesserSeat(team));
  const aiRunsClue = (team: Team) => mode === "ai" && !humanClue(team);
  const aiRunsGuess = (team: Team) => (mode === "ai" ? !humanGuess(team) : mode === "online" ? guesserSeat(team) === null && net!.mySeat === spymasterSeat(team) : false);
  const aiLevel = mode === "ai" ? config.aiLevel : AI_GUESSER_LEVEL;
  const iAmSpymaster = mode === "ai" ? variant === "spymaster" : mode === "online" ? net!.mySeat <= 1 : false;
  const myTeam: Team | null = mode === "ai" ? "a" : mode === "online" ? (net!.mySeat % 2 === 0 ? "a" : "b") : null;

  const [ack, setAck] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [clueWord, setClueWord] = useState("");
  const [clueCount, setClueCount] = useState(2);
  const [err, setErr] = useState<string | null>(null);
  const [aiGuessed, setAiGuessed] = useState(0);
  const phaseKey = `${state.turnId}-${state.phase}`;

  // reset per-phase UI
  const [prevPhase, setPrevPhase] = useState(phaseKey);
  if (prevPhase !== phaseKey) {
    setPrevPhase(phaseKey);
    setShowKey(false);
    setAiGuessed(0);
    setErr(null);
    setClueWord("");
  }

  const needsHandoff = mode === "local" && state.phase !== "over" && ack !== phaseKey;
  const actingHere = state.phase === "clue" ? humanClue(t) : state.phase === "guess" ? humanGuess(t) : false;
  const canAct = !paused && !ended && state.phase !== "over" && myTurn && actingHere && !needsHandoff;
  const keyVisible = state.phase === "over" || (mode === "local" ? state.phase === "clue" && !needsHandoff && showKey : iAmSpymaster);

  const left = useCountdown(
    TURN_SECONDS,
    phaseKey,
    () => {
      if (!(myTurn && actingHere) || state.phase === "over") return;
      shell.sound("foul");
      commit((s) => endTurn(s));
    },
    state.phase !== "over" && !needsHandoff,
  );
  useEffect(() => {
    if (left <= 5 && left > 0 && canAct) shell.sound("tick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  const memory = useMemo(
    () =>
      state.history
        .filter((h) => h.team === t && h !== state.history[state.history.length - 1])
        .filter((h) => h.guesses.filter((g) => state.key[state.words.indexOf(g)] === t).length < h.clue.count)
        .map((h) => h.clue.word),
    [state.history, state.key, state.words, t],
  );

  // computer spymaster
  useEffect(() => {
    if (state.phase !== "clue" || !aiRunsClue(t) || paused || ended) return;
    const tm = setTimeout(() => {
      commit((s) => giveClue(s, aiClue(s, config.aiLevel)));
      shell.sound("start");
    }, 1100);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.turnId, paused, ended]);

  // computer guesser
  useEffect(() => {
    if (state.phase !== "guess" || !aiRunsGuess(t) || paused || ended) return;
    const tm = setTimeout(() => {
      const i = aiGuess(state, aiLevel, aiGuessed, aiLevel === 5 ? memory : []);
      if (i < 0) {
        commit((s) => endTurn(s));
        return;
      }
      setAiGuessed((n) => n + 1);
      reveal(i);
    }, 1000);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, paused, ended, aiGuessed]);

  const reveal = (i: number) => {
    const out = guess(state, i);
    commit(out.state);
    shell.sound(out.role === "x" ? "foul" : out.role === t ? "coin" : "tap");
  };

  const submitClue = () => {
    const e = validateClue(state, clueWord);
    if (e) {
      setErr(e);
      shell.sound("foul");
      return;
    }
    commit((s) => giveClue(s, { word: clueWord.trim().toUpperCase(), count: clueCount }));
    shell.sound("start");
  };

  // autosave + finish
  useEffect(() => {
    if (ended) return;
    shell.autosave(state);
    if (state.phase === "over" && state.winner) shell.finish(resultFor(state.winner));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function resultFor(winner: Team | null, reason?: "resign" | "end"): MatchResult {
    const outcome: MatchResult["outcome"] = reason === "resign" ? "resigned" : winner === null ? "abandoned" : myTeam === null ? "completed" : winner === myTeam ? "win" : "loss";
    return {
      outcome,
      winner: winner ? `Team ${TEAM_NAME[winner]}` : null,
      moves: state.guesses,
      score: `Amber ${9 - remaining(state, "a")}/9 · Teal ${8 - remaining(state, "b")}/8`,
      details: { reason: state.reason || reason, clues: state.history.map((h) => `${TEAM_NAME[h.team]}: ${h.clue.word} ${h.clue.count} → ${h.guesses.join(", ") || "–"}`), role: mode === "ai" ? variant : null },
    };
  }
  useEffect(() => {
    shell.setSummary((reason) => {
      if (reason === "resign") return { ...resultFor(other(myTeam ?? "a"), "resign"), outcome: "resigned" };
      const a = 9 - remaining(state, "a");
      const b = 8 - remaining(state, "b");
      return resultFor(a === b ? null : a > b ? "a" : "b", "end");
    });
  });

  const teamLabel = (team: Team) => {
    if (mode === "ai") return team === "a" ? "You + CPU" : `CPU L${config.aiLevel}`;
    if (mode === "online") {
      const sm = net!.seats[spymasterSeat(team)]?.name;
      const g = guesserSeat(team);
      return g !== null ? `${sm} & ${net!.seats[g]?.name}` : `${sm} + CPU guesser`;
    }
    return "Pass & Play";
  };

  const status = (() => {
    if (state.phase === "over") return `${TEAM_NAME[state.winner!]} wins: ${state.reason}.`;
    if (state.phase === "clue") return humanClue(t) ? `${TEAM_NAME[t]} spymaster: give a one-word clue and a number.` : `${TEAM_NAME[t]} spymaster is thinking…`;
    if (humanGuess(t)) return `${TEAM_NAME[t]}: tap up to ${state.guessesLeft > 20 ? "any number of" : state.guessesLeft} card${state.guessesLeft === 1 ? "" : "s"}.`;
    return `${TEAM_NAME[t]} ${aiRunsGuess(t) ? "computer guesser" : "guessers"} choosing…`;
  })();

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {(["a", "b"] as Team[]).map((team, k) => (
          <div key={team} className={cx("tt-card px-3 py-2", k === 1 && "order-3 text-right", t === team && state.phase !== "over" && (team === "a" ? "border-accent" : "border-valid"))}>
            <p className={cx("text-xs font-bold", team === "a" ? "text-accent" : "text-valid")}>{TEAM_NAME[team]}</p>
            <p className="font-mono text-xl font-black">{remaining(state, team)}</p>
            <p className="truncate text-[10px] text-dim">{teamLabel(team)}</p>
          </div>
        ))}
        <div className="order-2 text-center">
          <p className={cx("font-mono text-2xl font-black tabular-nums", left <= 10 ? "text-alert" : "text-ink")}>{state.phase === "over" ? "–" : left}</p>
          <p className="text-[10px] text-dim">sec</p>
        </div>
      </div>

      <div className={cx("tt-card flex min-h-12 items-center justify-center gap-3 px-3 py-2", state.clue && (t === "a" ? "border-accent" : "border-valid"))}>
        {state.clue && state.phase === "guess" ? (
          <>
            <span className="text-xs text-dim">Clue</span>
            <span className="font-mono text-lg font-black tracking-widest">{state.clue.word}</span>
            <span className={cx("rounded-md px-2 font-mono text-lg font-black text-bg", t === "a" ? "bg-accent" : "bg-valid")}>{state.clue.count}</span>
          </>
        ) : (
          <span className="text-xs text-muted">{status}</span>
        )}
      </div>

      <div className="relative">
        <div className="grid grid-cols-5 gap-1.5">
          {state.words.map((w, i) => {
            const role = state.key[i];
            const rev = state.revealed[i];
            const clickable = canAct && state.phase === "guess" && !rev;
            return (
              <button
                key={i}
                disabled={!clickable}
                onClick={() => reveal(i)}
                className={cx(
                  "relative flex aspect-[4/3] items-center justify-center rounded-lg border-2 px-0.5 text-center font-bold uppercase leading-tight transition",
                  "text-[9px] min-[400px]:text-[10px] sm:text-xs",
                  rev ? ROLE_STYLE[role].card : cx("bg-surface text-board-light", keyVisible ? ROLE_STYLE[role].mark : "border-line", keyVisible && role === "x" && "bg-alert/15"),
                  clickable && "hover:border-ink active:scale-95",
                )}
              >
                <span className={cx("break-all", rev && "opacity-80")}>{w}</span>
                {!rev && keyVisible && <span className={cx("absolute right-1 top-1 h-1.5 w-1.5 rounded-full", role === "a" ? "bg-accent" : role === "b" ? "bg-valid" : role === "x" ? "bg-alert" : "bg-dim")} />}
              </button>
            );
          })}
        </div>

        {needsHandoff && !paused && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-bg/95 p-4 backdrop-blur">
            <div className="tt-pop max-w-xs text-center">
              <p className={cx("text-xs font-bold uppercase tracking-widest", t === "a" ? "text-accent" : "text-valid")}>{TEAM_NAME[t]} team</p>
              <p className="mt-2 text-lg font-bold">{state.phase === "clue" ? "Pass the device to the spymaster" : "Pass the device to the guessers"}</p>
              <p className="mt-1 text-sm text-muted">{state.phase === "clue" ? "Guessers, look away. The key is hidden until the spymaster taps below." : `The clue is ${state.clue?.word} ${state.clue?.count}. The key stays hidden.`}</p>
              <button className="tt-btn-primary mt-4 w-full" onClick={() => setAck(phaseKey)}>
                {state.phase === "clue" ? "I'm the spymaster" : "Start guessing"}
              </button>
            </div>
          </div>
        )}
      </div>

      {canAct && state.phase === "clue" && (
        <div className="tt-card space-y-2 p-3">
          {mode === "local" && (
            <label className="flex items-center justify-between text-xs text-muted">
              <span>Show spymaster key</span>
              <button onClick={() => setShowKey((v) => !v)} className={cx("relative h-6 w-11 rounded-full transition", showKey ? "bg-accent" : "bg-line")} aria-pressed={showKey}>
                <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-board-light transition", showKey ? "left-[22px]" : "left-0.5")} />
              </button>
            </label>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submitClue();
            }}
          >
            <input className="tt-input flex-1 uppercase" placeholder="One-word clue" value={clueWord} onChange={(e) => (setClueWord(e.target.value), setErr(null))} maxLength={20} autoComplete="off" />
            <select className="tt-input w-16" value={clueCount} onChange={(e) => setClueCount(Number(e.target.value))} aria-label="Number of words">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button className="tt-btn-primary" disabled={!clueWord.trim()}>
              Give
            </button>
          </form>
          {err && <p className="text-xs text-alert">{err}</p>}
        </div>
      )}

      {canAct && state.phase === "guess" && (
        <button className="tt-btn w-full" onClick={() => commit((s) => endTurn(s))}>
          End guessing
        </button>
      )}

      {state.history.length > 0 && (
        <div className="tt-card max-h-36 space-y-1 overflow-y-auto p-3 text-xs">
          {state.history
            .slice()
            .reverse()
            .map((h, k) => (
              <p key={k} className="text-muted">
                <b className={h.team === "a" ? "text-accent" : "text-valid"}>{TEAM_NAME[h.team]}</b> <span className="font-mono text-ink">{h.clue.word} {h.clue.count}</span> → {h.guesses.join(", ") || "…"}
              </p>
            ))}
        </div>
      )}
    </div>
  );
}
