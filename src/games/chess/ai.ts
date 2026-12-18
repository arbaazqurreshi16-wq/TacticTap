import { Chess, type Move } from "chess.js";
import type { AiLevel } from "@/lib/types";
import { pick } from "@/lib/util";

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables from white's perspective (rank 8 first), small positional nudges.
const PST: Record<string, number[]> = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

/** Material only, from white's perspective. */
function material(chess: Chess) {
  let s = 0;
  for (const row of chess.board()) for (const sq of row) if (sq) s += (sq.color === "w" ? 1 : -1) * VAL[sq.type];
  return s;
}

/** Material + piece-square tables, from white's perspective. */
function evaluate(chess: Chess) {
  let s = 0;
  const b = chess.board();
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const sq = b[r][f];
      if (!sq) continue;
      const idx = sq.color === "w" ? r * 8 + f : (7 - r) * 8 + f;
      s += (sq.color === "w" ? 1 : -1) * (VAL[sq.type] + PST[sq.type][idx]);
    }
  return s;
}

function orderMoves(moves: Move[]) {
  const score = (m: Move) => (m.captured ? 10 * VAL[m.captured] - VAL[m.piece] : 0) + (m.promotion ? 800 : 0) + (m.san.includes("+") ? 50 : 0);
  return moves.sort((a, b) => score(b) - score(a));
}

function minimax(chess: Chess, depth: number, alpha: number, beta: number, maximizing: boolean, prune: boolean): number {
  if (depth === 0) return evaluate(chess);
  const moves = orderMoves(chess.moves({ verbose: true }));
  if (!moves.length) return chess.inCheck() ? (maximizing ? -100000 - depth : 100000 + depth) : 0;
  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      best = Math.max(best, minimax(chess, depth - 1, alpha, beta, false, prune));
      chess.undo();
      alpha = Math.max(alpha, best);
      if (prune && beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    chess.move(m);
    best = Math.min(best, minimax(chess, depth - 1, alpha, beta, true, prune));
    chess.undo();
    beta = Math.min(beta, best);
    if (prune && beta <= alpha) break;
  }
  return best;
}

function searchBest(chess: Chess, depth: number, prune: boolean): Move {
  const side = chess.turn();
  const moves = orderMoves(chess.moves({ verbose: true }));
  let best: Move[] = [];
  let bestScore = -Infinity;
  let alpha = -Infinity;
  let beta = Infinity;
  for (const m of moves) {
    chess.move(m);
    // root-level window: keeps pruning effective while still finding all equally-best moves
    const raw = minimax(chess, depth - 1, prune ? alpha : -Infinity, prune ? beta : Infinity, side === "b", prune);
    chess.undo();
    const score = side === "w" ? raw : -raw;
    if (prune) {
      if (side === "w") alpha = Math.max(alpha, raw - 1);
      else beta = Math.min(beta, raw + 1);
    }
    if (score > bestScore) {
      bestScore = score;
      best = [m];
    } else if (score === bestScore) best.push(m);
  }
  return pick(best);
}

/**
 * Levels:
 * 1 random legal move · 2 favours captures · 3 one-ply material evaluation ·
 * 4 minimax depth 2 · 5 minimax depth 3 with alpha-beta pruning.
 */
export function chooseMove(fen: string, level: AiLevel): Move | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  switch (level) {
    case 1:
      return pick(moves);
    case 2: {
      const caps = moves.filter((m) => m.captured);
      if (!caps.length) return pick(moves);
      const top = Math.max(...caps.map((m) => VAL[m.captured!]));
      return pick(caps.filter((m) => VAL[m.captured!] === top));
    }
    case 3: {
      const side = chess.turn() === "w" ? 1 : -1;
      let best: Move[] = [];
      let bestScore = -Infinity;
      for (const m of moves) {
        chess.move(m);
        const s = side * material(chess) + (chess.isCheckmate() ? 100000 : 0);
        chess.undo();
        if (s > bestScore) {
          bestScore = s;
          best = [m];
        }
        else if (s === bestScore) best.push(m);
      }
      return pick(best);
    }
    case 4:
      return searchBest(chess, 2, false);
    case 5:
      return searchBest(chess, 3, true);
  }
}
