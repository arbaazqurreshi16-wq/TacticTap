"use client";

import { useEffect, useMemo, useState } from "react";
import { useShell } from "@/components/GameShell";
import { useSyncedState } from "@/lib/multiplayer/net";
import type { MatchResult } from "@/lib/types";
import { cx } from "@/lib/util";
import { LUDO_STYLE, TokenShape } from "./tokens";
import { HOME, HOME_COL, LAST_TRACK, SAFE, START, TRACK, YARD, applyMove, applyRoll, chooseToken, initialLudo, movableTokens, passTurn, type LudoState } from "./engine";

const C = 40; // cell size in svg units

function cellOf(color: number, progress: number, idx: number): [number, number] {
  if (progress === -1) {
    const [r0, c0] = YARD[color];
    const spots: [number, number][] = [
      [1.5, 1.5],
      [1.5, 3.5],
      [3.5, 1.5],
      [3.5, 3.5],
    ];
    return [r0 + spots[idx][0], c0 + spots[idx][1]];
  }
  if (progress <= LAST_TRACK) {
    const [r, c] = TRACK[(START[color] + progress) % 52];
    return [r + 0.5, c + 0.5];
  }
  if (progress < HOME) {
    const [r, c] = HOME_COL[color][progress - LAST_TRACK - 1];
    return [r + 0.5, c + 0.5];
  }
  // finished: inside the centre triangle of that colour
  const centre: [number, number][] = [
    [7.5, 6.6],
    [6.6, 7.5],
    [7.5, 8.4],
    [8.4, 7.5],
  ];
  return centre[color];
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
};

export function Die({ value, rolling, active, onClick, disabled }: { value: number | null; rolling: boolean; active: boolean; onClick?: () => void; disabled?: boolean }) {
  const [face, setFace] = useState(value ?? 1);
  useEffect(() => {
    if (!rolling) return;
    const id = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 70);
    return () => clearInterval(id);
  }, [rolling]);
  const shown = rolling ? face : (value ?? face);
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={value ? `Die shows ${value}` : "Roll die"}
      className={cx("relative h-16 w-16 shrink-0 rounded-2xl border-2 bg-board-light transition active:scale-95 disabled:active:scale-100", active ? "border-accent shadow-[0_0_0_4px_rgba(229,169,60,0.25)]" : "border-line", rolling && "animate-spin [animation-duration:0.4s]")}
    >
      <svg viewBox="0 0 1 1" className="absolute inset-2">
        {(PIPS[shown] ?? []).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={0.1} fill="#0A0A0A" />
        ))}
      </svg>
    </button>
  );
}

export default function LudoGame() {
  const shell = useShell();
  const { config, net, paused, ended } = shell;
  const isAi = config.mode === "ai";
  const players = net ? net.seats.length : config.players;

  const [flash, setFlash] = useState(0);
  const [state, commit, myTurn, stateRef] = useSyncedState<LudoState>(() => (shell.resumeState as LudoState) ?? initialLudo(players), {
    net,
    turnOf: (s) => (s.phase === "over" ? -1 : s.turn),
    validate: (prev, next) => {
      if (prev.phase === "roll") {
        if (next.phase === "move") return next.dice !== null && next.dice >= 1 && next.dice <= 6 && JSON.stringify(next.tokens) === JSON.stringify(prev.tokens);
        // third six: the turn is forfeited and the streak's moves are undone
        if (next.forfeit) return next.dice === 6 && (prev.sixes ?? 0) === 2 && JSON.stringify(next.tokens) === JSON.stringify(prev.streakStart?.tokens ?? prev.tokens);
        // roll with no legal move → pass
        return next.turn === (prev.turn + 1) % prev.colors.length && JSON.stringify(next.tokens) === JSON.stringify(prev.tokens);
      }
      if (prev.phase === "move" && prev.dice) {
        const color = prev.colors[prev.turn];
        if (!movableTokens(prev, color, prev.dice).length) return next.turn === (prev.turn + 1) % prev.colors.length && JSON.stringify(next.tokens) === JSON.stringify(prev.tokens);
        return movableTokens(prev, color, prev.dice).some((ti) => JSON.stringify(applyMove(prev, ti, prev.colors.map(String)).state.tokens) === JSON.stringify(next.tokens));
      }
      return false;
    },
    onRemote: (prev, next) => {
      if (next.forfeit) {
        shell.sound("foul");
        setFlash((f) => f + 1);
      } else if (next.dice && next.dice !== prev.dice) shell.sound("dice");
      else if (next.moves !== prev.moves) shell.sound(next.captures.some((c, i) => c !== prev.captures[i]) ? "capture" : "move");
    },
  });

  const names = useMemo(
    () =>
      state.colors.map((c, seat) => {
        if (net) return net.seats[seat]?.name ?? `Player ${seat + 1}`;
        if (isAi) return seat === 0 ? shell.playerName : `CPU ${seat} (L${config.aiLevel})`;
        return `${LUDO_STYLE[c].name}`;
      }),
    [state.colors, net, isAi, shell.playerName, config.aiLevel],
  );

  const [rolling, setRolling] = useState(false);
  const color = state.colors[state.turn];
  const isAiTurn = isAi && state.turn !== 0;
  const mySeat = net ? net.mySeat : isAi ? 0 : null;
  const canAct = !paused && !ended && !rolling && myTurn && !isAiTurn && state.phase !== "over";
  const movable = state.phase === "move" && state.dice ? movableTokens(state, color, state.dice) : [];

  const roll = () => {
    if (state.phase !== "roll") return;
    setRolling(true);
    shell.sound("dice");
    setTimeout(() => {
      setRolling(false);
      const dice = 1 + Math.floor(Math.random() * 6);
      const next = applyRoll(stateRef.current, dice, names);
      commit(next);
      if (next.forfeit) {
        shell.sound("foul");
        setFlash((f) => f + 1);
      }
    }, 520);
  };

  const move = (ti: number) => {
    const out = applyMove(state, ti, names);
    commit(out.state);
    shell.sound(out.captured ? "capture" : out.reachedHome ? "coin" : "move");
  };

  // auto-pass when the roll has no legal move
  useEffect(() => {
    if (paused || ended || state.phase !== "move" || !state.dice || movable.length) return;
    if (net && !myTurn) return;
    const t = setTimeout(() => commit((s) => passTurn(s, names)), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, paused, ended]);

  // computer turns
  useEffect(() => {
    if (!isAiTurn || paused || ended || rolling || state.phase === "over") return;
    if (state.phase === "roll") {
      const t = setTimeout(roll, 650);
      return () => clearTimeout(t);
    }
    if (state.phase === "move" && movable.length) {
      const t = setTimeout(() => move(chooseToken(state, config.aiLevel)), 600);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, isAiTurn, paused, ended, rolling]);

  // autosave + finish
  useEffect(() => {
    if (ended) return;
    shell.autosave(state);
    if (state.phase === "over" && state.winner !== null) shell.finish(resultFor(state.winner));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const homeCount = (c: number) => state.tokens[c].filter((p) => p === HOME).length;
  const scoreLine = () => state.colors.map((c, i) => `${names[i]} ${homeCount(c)}/4`).join(" · ");

  function resultFor(winnerSeat: number | null, reason?: "resign" | "end"): MatchResult {
    const outcome: MatchResult["outcome"] =
      reason === "resign" ? "resigned" : winnerSeat === null ? "abandoned" : mySeat === null ? "completed" : winnerSeat === mySeat ? "win" : "loss";
    return {
      outcome,
      winner: winnerSeat !== null ? names[winnerSeat] : null,
      moves: state.moves,
      score: scoreLine(),
      details: { players: state.colors.length, home: state.colors.map(homeCount), captures: state.colors.map((c) => state.captures[c]) },
    };
  }
  useEffect(() => {
    shell.setSummary((reason) => {
      if (reason === "resign") return resultFor(null, "resign");
      // ended early: leader by tokens home then progress
      const prog = state.colors.map((c) => state.tokens[c].reduce((s, p) => s + Math.max(0, p), 0));
      const lead = prog.indexOf(Math.max(...prog));
      return { ...resultFor(null, "end"), winner: names[lead], details: { endedEarly: true, progress: prog } };
    });
  });

  // stack offsets for tokens sharing a cell
  const placed = useMemo(() => {
    const map = new Map<string, { color: number; ti: number }[]>();
    state.colors.forEach((c) =>
      state.tokens[c].forEach((p, ti) => {
        const [r, cc] = cellOf(c, p, ti);
        const key = `${r},${cc}`;
        map.set(key, [...(map.get(key) ?? []), { color: c, ti }]);
      }),
    );
    const out: { color: number; ti: number; x: number; y: number; r: number }[] = [];
    for (const [key, list] of map) {
      const [r, c] = key.split(",").map(Number);
      list.forEach((t, k) => {
        const n = list.length;
        const off = n > 1 ? (k - (n - 1) / 2) * 9 : 0;
        out.push({ ...t, x: c * C + off, y: r * C + (n > 1 ? off * 0.4 : 0), r: n > 1 ? 11 : 14 });
      });
    }
    return out;
  }, [state.tokens, state.colors]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {state.colors.map((c, seat) => (
          <div key={c} className={cx("tt-card flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5", seat === state.turn && state.phase !== "over" && "border-accent")}>
            <svg viewBox="0 0 30 30" className="h-5 w-5 shrink-0">
              <TokenShape color={c} cx={15} cy={15} r={10} />
            </svg>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">{names[seat]}</p>
              <p className="text-[10px] text-dim">
                {homeCount(c)}/4 home{state.captures[c] ? ` · ${state.captures[c]} cap` : ""}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="relative">
      {flash > 0 && <div key={flash} className="tt-flash pointer-events-none absolute inset-0 z-10 rounded-xl bg-alert" />}
      <svg viewBox="0 0 600 600" className="block aspect-square w-full touch-manipulation select-none rounded-xl border border-line bg-surface">
        {/* yards */}
        {YARD.map(([r, c], color) => {
          const active = state.colors.includes(color);
          const st = LUDO_STYLE[color];
          return (
            <g key={color} opacity={active ? 1 : 0.25}>
              <rect x={c * C + 4} y={r * C + 4} width={6 * C - 8} height={6 * C - 8} rx={18} fill="#0A0A0A" stroke={st.ring} strokeWidth={state.colors[state.turn] === color && state.phase !== "over" ? 5 : 2} />
              <rect x={c * C + C} y={r * C + C} width={4 * C} height={4 * C} rx={12} fill="#1F1F1F" stroke="#262626" strokeWidth={2} />
              {[
                [1.5, 1.5],
                [1.5, 3.5],
                [3.5, 1.5],
                [3.5, 3.5],
              ].map(([dr, dc], i) => (
                <circle key={i} cx={(c + dc) * C} cy={(r + dr) * C} r={16} fill="none" stroke="#262626" strokeWidth={2} />
              ))}
            </g>
          );
        })}
        {/* track */}
        {TRACK.map(([r, c], i) => {
          const startColor = START.indexOf(i);
          return (
            <g key={i}>
              <rect x={c * C} y={r * C} width={C} height={C} fill={SAFE.has(i) ? "#D4D4D4" : "#F5F5F5"} stroke="#0A0A0A" strokeWidth={1.5} />
              {SAFE.has(i) && startColor === -1 && <path d={star(c * C + C / 2, r * C + C / 2, 11, 5)} fill="none" stroke="#0A0A0A" strokeWidth={1.8} />}
              {startColor !== -1 && <rect x={c * C + 4} y={r * C + 4} width={C - 8} height={C - 8} fill="none" stroke={LUDO_STYLE[startColor].ring === "#F5F5F5" ? "#0A0A0A" : LUDO_STYLE[startColor].ring} strokeWidth={3} rx={4} />}
            </g>
          );
        })}
        {/* home columns */}
        {HOME_COL.map((col, color) =>
          col.map(([r, c], i) => (
            <rect key={`${color}-${i}`} x={c * C} y={r * C} width={C} height={C} fill="#1F1F1F" stroke={LUDO_STYLE[color].ring === "#F5F5F5" ? "#D4D4D4" : LUDO_STYLE[color].ring} strokeWidth={1.5} opacity={state.colors.includes(color) ? 1 : 0.3} />
          )),
        )}
        {/* centre */}
        <g>
          <path d={`M${6 * C} ${6 * C}L${7.5 * C} ${7.5 * C}L${6 * C} ${9 * C}Z`} fill="#141414" stroke="#F5F5F5" strokeWidth={1.5} />
          <path d={`M${6 * C} ${6 * C}L${7.5 * C} ${7.5 * C}L${9 * C} ${6 * C}Z`} fill="#0A0A0A" stroke="#D4D4D4" strokeWidth={1.5} />
          <path d={`M${9 * C} ${6 * C}L${7.5 * C} ${7.5 * C}L${9 * C} ${9 * C}Z`} fill="#141414" stroke="#E5A93C" strokeWidth={1.5} />
          <path d={`M${6 * C} ${9 * C}L${7.5 * C} ${7.5 * C}L${9 * C} ${9 * C}Z`} fill="#0A0A0A" stroke="#2EC4B6" strokeWidth={1.5} />
        </g>
        {/* tokens */}
        {placed.map(({ color: c, ti, x, y, r }) => {
          const isMovable = c === color && movable.includes(ti) && canAct;
          return (
            <g key={`${c}-${ti}`} onClick={() => isMovable && move(ti)} className={isMovable ? "cursor-pointer" : ""} style={{ transition: "transform 0.25s" }}>
              {isMovable && (
                <circle cx={x} cy={y} r={r + 7} fill="none" stroke="#2EC4B6" strokeWidth={3.5}>
                  <animate attributeName="r" values={`${r + 5};${r + 9};${r + 5}`} dur="1s" repeatCount="indefinite" />
                </circle>
              )}
              <TokenShape color={c} cx={x} cy={y} r={r} />
              {isMovable && <circle cx={x} cy={y} r={r + 12} fill="transparent" />}
            </g>
          );
        })}
      </svg>
      </div>

      <div className="tt-card flex items-center gap-3 p-3">
        <Die value={state.dice} rolling={rolling} active={canAct && state.phase === "roll"} disabled={!canAct || state.phase !== "roll"} onClick={roll} />
        <div className="min-w-0 flex-1">
          <p className={cx("text-sm font-semibold", state.phase !== "over" && "text-accent")}>
            {state.phase === "over"
              ? `${names[state.winner!]} wins!`
              : isAiTurn
                ? `${names[state.turn]} is playing…`
                : net && !myTurn
                  ? `Waiting for ${names[state.turn]}…`
                  : state.phase === "roll"
                    ? `${names[state.turn]}: tap the die to roll`
                    : movable.length
                      ? "Tap a highlighted token to move"
                      : "No legal move"}
          </p>
          <p className={cx("truncate text-xs", state.forfeit ? "text-alert" : "text-muted")}>{state.log}</p>
          {(state.sixes ?? 0) > 0 && state.phase !== "over" && (
            <p className="text-[10px] text-accent">
              Six streak: {state.sixes}/3{state.sixes === 2 ? ". Another 6 forfeits the turn" : ""}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function star(cx: number, cy: number, R: number, n: number) {
  let d = "";
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? R : R * 0.45;
    const a = (Math.PI / n) * i - Math.PI / 2;
    d += `${i === 0 ? "M" : "L"}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }
  return d + "Z";
}
