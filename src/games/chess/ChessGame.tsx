"use client";

import { Chess, type Square } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, useShell, useShellClock } from "@/components/GameShell";
import { useSyncedState } from "@/lib/multiplayer/net";
import type { MatchResult } from "@/lib/types";
import { cx, formatDuration } from "@/lib/util";
import { requestAiMove } from "./aiClient";
import { PIECE_VALUE, PieceIcon, PieceSvg, type PieceType } from "./pieces";

interface MoveRec {
  from: string;
  to: string;
  promotion?: string;
}
interface ChessState {
  moves: MoveRec[];
  /** ms spent by each side */
  clocks: { w: number; b: number };
  /** which colour the local human plays in vs-computer mode */
  human: "w" | "b";
}

const FILES = "abcdefgh";

function replay(moves: MoveRec[]) {
  const c = new Chess();
  for (const m of moves) c.move(m);
  return c;
}

export default function ChessGame() {
  const shell = useShell();
  const { config, net, paused, ended } = shell;
  const isAi = config.mode === "ai";

  const [state, commit, myTurn] = useSyncedState<ChessState>(
    () =>
      (shell.resumeState as ChessState) ?? {
        moves: [],
        clocks: { w: 0, b: 0 },
        human: config.variant === "b" ? "b" : config.variant === "random" ? (config.seed % 2 ? "b" : "w") : "w",
      },
    {
      net,
      turnOf: (s) => (replay(s.moves).turn() === "w" ? 0 : 1),
      validate: (prev, next) => {
        if (next.moves.length !== prev.moves.length + 1) return false;
        if (prev.moves.some((m, i) => m.from !== next.moves[i].from || m.to !== next.moves[i].to)) return false;
        try {
          replay(prev.moves).move(next.moves[next.moves.length - 1]);
          return true;
        } catch {
          return false;
        }
      },
      onRemote: (_p, next) => {
        turnStart.current = shell.getElapsedMs();
        const c = replay(next.moves);
        const last = c.history({ verbose: true }).at(-1);
        shell.sound(last?.captured ? "capture" : "move");
      },
    },
  );

  const chess = useMemo(() => replay(state.moves), [state.moves]);
  const history = useMemo(() => chess.history({ verbose: true }), [chess]);
  const turn = chess.turn();
  const mySide: "w" | "b" | null = net ? (net.mySeat === 0 ? "w" : "b") : isAi ? state.human : null;
  const aiSide = isAi ? (state.human === "w" ? "b" : "w") : null;
  const flipped = mySide === "b";

  const [selected, setSelected] = useState<Square | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [thinking, setThinking] = useState(false);
  const turnStart = useRef(shell.getElapsedMs());

  const legalTargets = useMemo(() => (selected ? chess.moves({ square: selected, verbose: true }) : []), [chess, selected]);
  const last = history.at(-1);
  const checkSq = useMemo(() => {
    if (!chess.inCheck()) return null;
    for (const row of chess.board()) for (const sq of row) if (sq && sq.type === "k" && sq.color === turn) return sq.square;
    return null;
  }, [chess, turn]);

  const captured = useMemo(() => {
    const byWhite: PieceType[] = [];
    const byBlack: PieceType[] = [];
    for (const m of history) if (m.captured) (m.color === "w" ? byWhite : byBlack).push(m.captured as PieceType);
    const sort = (a: PieceType, b: PieceType) => PIECE_VALUE[b] - PIECE_VALUE[a];
    return { w: byWhite.sort(sort), b: byBlack.sort(sort) };
  }, [history]);
  const matDiff = captured.w.reduce((s, p) => s + PIECE_VALUE[p], 0) - captured.b.reduce((s, p) => s + PIECE_VALUE[p], 0);

  const names = useMemo(() => {
    if (net) return { w: net.seats[0]?.name ?? "White", b: net.seats[1]?.name ?? "Black" };
    if (isAi) return state.human === "w" ? { w: shell.playerName, b: `Computer L${config.aiLevel}` } : { w: `Computer L${config.aiLevel}`, b: shell.playerName };
    return { w: "White", b: "Black" };
  }, [net, isAi, state.human, shell.playerName, config.aiLevel]);

  const buildPgn = (c: Chess, result: string) => {
    c.setHeader("Event", "TacticTap");
    c.setHeader("Site", net ? `Room ${net.roomCode}` : "TacticTap");
    c.setHeader("Date", new Date().toISOString().slice(0, 10).replace(/-/g, "."));
    c.setHeader("White", names.w);
    c.setHeader("Black", names.b);
    c.setHeader("Result", result);
    return c.pgn();
  };

  const resultFor = (winnerColor: "w" | "b" | null, termination: string): MatchResult => {
    const c = replay(state.moves);
    const pgnResult = winnerColor === "w" ? "1-0" : winnerColor === "b" ? "0-1" : "1/2-1/2";
    const pgn = buildPgn(c, pgnResult);
    const winner = winnerColor ? names[winnerColor] : null;
    const outcome: MatchResult["outcome"] =
      winnerColor === null ? "draw" : mySide ? (winnerColor === mySide ? "win" : termination === "resignation" ? "resigned" : "loss") : "completed";
    return {
      outcome,
      winner,
      moves: c.history().length,
      score: pgnResult,
      details: { pgn, termination, winnerColor, aiLevel: isAi ? config.aiLevel : null, timestamp: new Date().toISOString(), humanColor: isAi ? state.human : null },
    };
  };

  // summary for Resign / End Game
  useEffect(() => {
    shell.setSummary((reason) => {
      if (reason === "resign" && mySide) return resultFor(mySide === "w" ? "b" : "w", "resignation");
      return { ...resultFor(null, "ended early"), outcome: mySide ? "abandoned" : "abandoned", winner: null };
    });
  });

  // autosave + game over detection
  useEffect(() => {
    if (ended) return;
    shell.autosave(state);
    if (chess.isGameOver()) {
      if (chess.isCheckmate()) shell.finish(resultFor(turn === "w" ? "b" : "w", "checkmate"));
      else
        shell.finish(
          resultFor(
            null,
            chess.isStalemate() ? "stalemate" : chess.isThreefoldRepetition() ? "threefold repetition" : chess.isInsufficientMaterial() ? "insufficient material" : "50-move rule",
          ),
        );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const doMove = (m: MoveRec) => {
    const now = shell.getElapsedMs();
    const spent = now - turnStart.current;
    turnStart.current = now;
    let capturedPiece = false;
    try {
      const res = new Chess(chess.fen()).move(m);
      capturedPiece = Boolean(res.captured);
    } catch {
      shell.sound("foul");
      return;
    }
    commit((s) => ({ ...s, moves: [...s.moves, m], clocks: { ...s.clocks, [turn]: s.clocks[turn] + spent } }));
    shell.sound(capturedPiece ? "capture" : "move");
    setSelected(null);
  };

  // computer move
  useEffect(() => {
    if (!aiSide || turn !== aiSide || paused || ended || chess.isGameOver()) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show "thinking" while the timer runs
    setThinking(true);
    let cancelled = false;
    const fen = chess.fen();
    const t = setTimeout(async () => {
      const m = await requestAiMove(fen, config.aiLevel);
      if (cancelled) return;
      setThinking(false);
      if (m) doMove(m);
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chess, aiSide, turn, paused, ended]);

  const canInteract = !paused && !ended && !thinking && myTurn && (mySide === null || turn === mySide);

  const onSquare = (sq: Square) => {
    if (!canInteract) return;
    const piece = chess.get(sq);
    if (selected) {
      const mv = legalTargets.find((m) => m.to === sq);
      if (mv) {
        if (mv.promotion) setPromo({ from: selected, to: sq });
        else doMove({ from: selected, to: sq });
        return;
      }
      if (piece && piece.color === turn) {
        setSelected(sq);
        shell.sound("tap");
        return;
      }
      if (sq !== selected) shell.sound("foul");
      setSelected(null);
      return;
    }
    if (piece && piece.color === turn) {
      setSelected(sq);
      shell.sound("tap");
    }
  };

  const squares: { sq: Square; x: number; y: number; light: boolean }[] = [];
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const file = flipped ? 7 - f : f;
      const rank = flipped ? r + 1 : 8 - r;
      squares.push({ sq: `${FILES[file]}${rank}` as Square, x: f * 100, y: r * 100, light: (file + rank) % 2 === 1 });
    }
  const pos = (sq: string) => {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]);
    return flipped ? { x: (7 - f) * 100, y: (r - 1) * 100 } : { x: f * 100, y: (8 - r) * 100 };
  };

  const topColor = flipped ? "w" : "b";
  const bottomColor = flipped ? "b" : "w";

  return (
    <div className="space-y-2">
      <PlayerBar color={topColor} name={names[topColor]} active={turn === topColor && !ended} captured={captured[topColor]} diff={topColor === "w" ? matDiff : -matDiff} clockMs={state.clocks[topColor]} turnStart={turnStart} live={turn === topColor} thinking={thinking && aiSide === topColor} />

      <div className="relative">
        <svg viewBox="0 0 800 800" className="block aspect-square w-full touch-manipulation select-none rounded-xl border border-line">
          {squares.map(({ sq, x, y, light }) => (
            <g key={sq} onClick={() => onSquare(sq)} className={canInteract ? "cursor-pointer" : ""}>
              <rect x={x} y={y} width={100} height={100} fill={light ? "#E5E5E5" : "#262626"} />
              {last && (last.from === sq || last.to === sq) && <rect x={x} y={y} width={100} height={100} fill="#E5A93C" opacity={0.42} />}
              {checkSq === sq && <rect x={x + 3} y={y + 3} width={94} height={94} fill="#EF4444" fillOpacity={0.35} stroke="#EF4444" strokeWidth={6} />}
              {selected === sq && <rect x={x + 4} y={y + 4} width={92} height={92} fill="none" stroke="#2EC4B6" strokeWidth={8} />}
            </g>
          ))}
          {/* coordinates */}
          {Array.from({ length: 8 }, (_, i) => (
            <g key={i} pointerEvents="none" fontSize={16} fontWeight={700} fontFamily="ui-monospace, monospace">
              <text x={i * 100 + 88} y={794} fill={i % 2 === 0 ? "#262626" : "#E5E5E5"} textAnchor="middle">
                {FILES[flipped ? 7 - i : i]}
              </text>
              <text x={6} y={i * 100 + 20} fill={i % 2 === 0 ? "#262626" : "#E5E5E5"}>
                {flipped ? i + 1 : 8 - i}
              </text>
            </g>
          ))}
          {/* pieces */}
          {chess.board().flatMap((row) =>
            row.map((p) => {
              if (!p) return null;
              const { x, y } = pos(p.square);
              return (
                <g key={p.square} pointerEvents="none">
                  <PieceSvg type={p.type} color={p.color} x={x + 8} y={y + 8} size={84} />
                </g>
              );
            }),
          )}
          {/* legal move indicators */}
          {legalTargets.map((m) => {
            const { x, y } = pos(m.to);
            return m.captured ? (
              <circle key={m.to} cx={x + 50} cy={y + 50} r={44} fill="none" stroke="#2EC4B6" strokeWidth={7} pointerEvents="none" />
            ) : (
              <circle key={m.to} cx={x + 50} cy={y + 50} r={14} fill="#2EC4B6" pointerEvents="none" />
            );
          })}
        </svg>
      </div>

      <PlayerBar color={bottomColor} name={names[bottomColor]} active={turn === bottomColor && !ended} captured={captured[bottomColor]} diff={bottomColor === "w" ? matDiff : -matDiff} clockMs={state.clocks[bottomColor]} turnStart={turnStart} live={turn === bottomColor} thinking={thinking && aiSide === bottomColor} />

      <div className="tt-card flex items-center justify-between gap-3 p-3 text-xs">
        <span className={cx("font-semibold", chess.inCheck() ? "text-alert" : turn === mySide || !mySide ? "text-accent" : "text-muted")}>
          {chess.inCheck() ? "Check! " : ""}
          {mySide ? (turn === mySide ? "Your move" : thinking ? "Computer is thinking…" : `${names[turn]} to move`) : `${turn === "w" ? "White" : "Black"} to move`}
        </span>
        <span className="font-mono text-dim">Move {Math.floor(history.length / 2) + 1}</span>
      </div>

      {history.length > 0 && (
        <div className="tt-card max-h-28 overflow-y-auto p-3 font-mono text-xs leading-6 text-muted">
          {history.map((m, i) => (
            <span key={i} className={cx(i === history.length - 1 && "text-accent")}>
              {i % 2 === 0 && <span className="text-dim">{i / 2 + 1}. </span>}
              {m.san}{" "}
            </span>
          ))}
        </div>
      )}

      {promo && (
        <Modal onClose={() => setPromo(null)}>
          <p className="mb-3 text-center font-bold">Promote pawn to</p>
          <div className="grid grid-cols-4 gap-2">
            {(["q", "r", "b", "n"] as const).map((p) => (
              <button
                key={p}
                className="tt-btn aspect-square p-1"
                onClick={() => {
                  doMove({ ...promo, promotion: p });
                  setPromo(null);
                }}
              >
                <PieceIcon type={p} color={turn} className="h-full w-full" />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function PlayerBar({
  color,
  name,
  active,
  captured,
  diff,
  clockMs,
  turnStart,
  live,
  thinking,
}: {
  color: "w" | "b";
  name: string;
  active: boolean;
  captured: PieceType[];
  diff: number;
  clockMs: number;
  turnStart: React.RefObject<number>;
  live: boolean;
  thinking: boolean;
}) {
  const now = useShellClock(500);
  const shown = clockMs + (live && active ? Math.max(0, now - turnStart.current) : 0);
  const opp = color === "w" ? "b" : "w";
  return (
    <div className={cx("tt-card flex items-center gap-3 px-3 py-2 transition", active && "border-accent")}>
      <span className={cx("h-4 w-4 shrink-0 rounded-full border", color === "w" ? "border-board-light-2 bg-board-light" : "border-dim bg-board-dark")} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {name} {thinking && <span className="ml-1 animate-pulse text-xs text-accent">thinking…</span>}
        </p>
        <div className="flex h-4 items-center">
          {captured.map((p, i) => (
            <PieceIcon key={i} type={p} color={opp} className="-mr-1 h-4 w-4" />
          ))}
          {diff > 0 && <span className="ml-2 text-[11px] text-dim">+{diff}</span>}
        </div>
      </div>
      <span className={cx("rounded-lg px-2 py-1 font-mono text-sm tabular-nums", active ? "bg-accent text-bg" : "bg-bg text-muted")}>{formatDuration(shown / 1000)}</span>
    </div>
  );
}
