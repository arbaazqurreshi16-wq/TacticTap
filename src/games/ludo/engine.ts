import type { AiLevel } from "@/lib/types";
import { pick } from "@/lib/util";

/** 52-square main track as [row, col] on a 15×15 grid, starting at colour 0's start square. */
export const TRACK: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];

export const START = [0, 13, 26, 39];
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const HOME_COL: [number, number][][] = [
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
];
/** yard origin [row, col] for each colour */
export const YARD: [number, number][] = [
  [0, 0],
  [0, 9],
  [9, 9],
  [9, 0],
];

export const LAST_TRACK = 50; // progress 0..50 on the main track
export const HOME = 56; // progress 51..55 home column, 56 finished

export interface LudoState {
  /** colours in play, by seat */
  colors: number[];
  /** tokens[color][i] = progress: -1 base, 0..50 track, 51..55 home column, 56 home */
  tokens: number[][];
  turn: number; // seat index
  dice: number | null;
  phase: "roll" | "move" | "over";
  moves: number;
  captures: number[]; // per colour
  winner: number | null; // seat index
  log: string;
  rollId: number;
  /** consecutive sixes rolled by the current player */
  sixes?: number;
  /** board as it was before the current six-streak started, restored on a third six */
  streakStart?: { tokens: number[][]; captures: number[]; moves: number } | null;
  /** set when the last roll forfeited the turn (third six) */
  forfeit?: boolean;
}

export function initialLudo(players: number): LudoState {
  const colors = players === 2 ? [0, 2] : players === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  return {
    colors,
    tokens: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
    turn: 0,
    dice: null,
    phase: "roll",
    moves: 0,
    captures: [0, 0, 0, 0],
    winner: null,
    log: "Roll the die. A 6 releases a token.",
    rollId: 0,
    sixes: 0,
    streakStart: null,
    forfeit: false,
  };
}

export const absOf = (color: number, progress: number) => (START[color] + progress) % 52;

export function movableTokens(s: LudoState, color: number, dice: number) {
  const out: number[] = [];
  s.tokens[color].forEach((p, i) => {
    if (p === -1 && dice === 6) out.push(i);
    else if (p >= 0 && p + dice <= HOME) out.push(i);
  });
  return out;
}

export interface MoveOutcome {
  state: LudoState;
  captured: boolean;
  reachedHome: boolean;
  released: boolean;
}

/** Apply moving token `ti` of the current seat by the rolled dice. Assumes the move is legal. */
export function applyMove(s: LudoState, ti: number, names: string[]): MoveOutcome {
  const color = s.colors[s.turn];
  const dice = s.dice!;
  const tokens = s.tokens.map((t) => t.slice());
  const from = tokens[color][ti];
  const to = from === -1 ? 0 : from + dice;
  tokens[color][ti] = to;
  let captured = false;
  if (to <= LAST_TRACK) {
    const abs = absOf(color, to);
    if (!SAFE.has(abs)) {
      for (const oc of s.colors) {
        if (oc === color) continue;
        tokens[oc] = tokens[oc].map((p) => {
          if (p >= 0 && p <= LAST_TRACK && absOf(oc, p) === abs) {
            captured = true;
            return -1;
          }
          return p;
        });
      }
    }
  }
  const reachedHome = to === HOME;
  const released = from === -1;
  const captures = s.captures.slice();
  if (captured) captures[color] += 1;
  const won = tokens[color].every((p) => p === HOME);
  const extra = !won && (dice === 6 || captured || reachedHome);
  const who = names[s.turn];
  const log = won
    ? `${who} brought every token home!`
    : captured
      ? `${who} captured a token${extra ? " and rolls again" : ""}.`
      : reachedHome
        ? `${who} reached home and rolls again.`
        : dice === 6
          ? `${who} rolled a 6 and rolls again.`
          : `${names[(s.turn + 1) % s.colors.length]} to roll.`;
  return {
    state: {
      ...s,
      tokens,
      captures,
      moves: s.moves + 1,
      dice: null,
      phase: won ? "over" : "roll",
      winner: won ? s.turn : null,
      turn: won || extra ? s.turn : (s.turn + 1) % s.colors.length,
      // the six-streak only survives while the same player keeps rolling sixes
      sixes: won || extra ? (s.sixes ?? 0) : 0,
      streakStart: won || extra ? (s.streakStart ?? null) : null,
      forfeit: false,
      log,
    },
    captured,
    reachedHome,
    released,
  };
}

/**
 * Roll the die for the current seat. A third consecutive 6 forfeits the turn: every move made during
 * the streak is undone (tokens and captures restored) and play passes to the next seat.
 */
export function applyRoll(s: LudoState, dice: number, names: string[]): LudoState {
  const who = names[s.turn];
  if (dice !== 6) {
    const ms = movableTokens(s, s.colors[s.turn], dice);
    return { ...s, dice, phase: "move", sixes: 0, streakStart: null, forfeit: false, rollId: s.rollId + 1, log: ms.length ? `${who} rolled ${dice}.` : `${who} rolled ${dice}. No legal move.` };
  }
  const sixes = (s.sixes ?? 0) + 1;
  const streakStart = sixes === 1 ? { tokens: s.tokens.map((t) => t.slice()), captures: s.captures.slice(), moves: s.moves } : (s.streakStart ?? null);
  if (sixes >= 3) {
    const next = (s.turn + 1) % s.colors.length;
    return {
      ...s,
      tokens: streakStart ? streakStart.tokens.map((t) => t.slice()) : s.tokens,
      captures: streakStart ? streakStart.captures.slice() : s.captures,
      dice,
      phase: "roll",
      turn: next,
      sixes: 0,
      streakStart: null,
      forfeit: true,
      rollId: s.rollId + 1,
      log: `${who} rolled three 6s in a row: turn forfeited and this turn's moves undone. ${names[next]} to roll.`,
    };
  }
  const ms = movableTokens(s, s.colors[s.turn], dice);
  return { ...s, dice, phase: "move", sixes, streakStart, forfeit: false, rollId: s.rollId + 1, log: ms.length ? `${who} rolled a 6 (${sixes} in a row).` : `${who} rolled a 6. No legal move.` };
}

export function passTurn(s: LudoState, names: string[]): LudoState {
  const next = (s.turn + 1) % s.colors.length;
  return { ...s, dice: null, phase: "roll", turn: next, sixes: 0, streakStart: null, forfeit: false, log: `No move for ${names[s.turn]}. ${names[next]} to roll.` };
}

/* ---------------- AI ---------------- */

function threatenedAt(s: LudoState, color: number, abs: number) {
  if (SAFE.has(abs)) return false;
  for (const oc of s.colors) {
    if (oc === color) continue;
    for (const p of s.tokens[oc]) {
      if (p >= 0 && p <= LAST_TRACK) {
        const d = (abs - absOf(oc, p) + 52) % 52;
        if (d >= 1 && d <= 6) return true;
      } else if (p === -1 && abs === START[oc]) return true;
    }
  }
  return false;
}

function wouldCapture(s: LudoState, color: number, to: number) {
  if (to > LAST_TRACK) return false;
  const abs = absOf(color, to);
  if (SAFE.has(abs)) return false;
  return s.colors.some((oc) => oc !== color && s.tokens[oc].some((p) => p >= 0 && p <= LAST_TRACK && absOf(oc, p) === abs));
}

/**
 * 1 random · 2 prefers leaving base · 3 captures first · 4 captures + safe squares ·
 * 5 weighted score of capture, safety, blocking and finishing.
 */
export function chooseToken(s: LudoState, level: AiLevel): number {
  const color = s.colors[s.turn];
  const dice = s.dice!;
  const opts = movableTokens(s, color, dice);
  if (opts.length <= 1 || level === 1) return pick(opts);
  const target = (i: number) => (s.tokens[color][i] === -1 ? 0 : s.tokens[color][i] + dice);
  const release = opts.filter((i) => s.tokens[color][i] === -1);
  const caps = opts.filter((i) => wouldCapture(s, color, target(i)));
  const safeLand = opts.filter((i) => {
    const t = target(i);
    return t > LAST_TRACK || SAFE.has(absOf(color, t));
  });

  if (level === 2) return release.length ? release[0] : pick(opts);
  if (level === 3) return caps.length ? caps[0] : release.length ? release[0] : pick(opts);
  if (level === 4) {
    if (caps.length) return caps[0];
    // escape a threatened token into safety first
    const escape = safeLand.filter((i) => {
      const p = s.tokens[color][i];
      return p >= 0 && p <= LAST_TRACK && threatenedAt(s, color, absOf(color, p));
    });
    if (escape.length) return escape[0];
    if (release.length) return release[0];
    if (safeLand.length) return safeLand[0];
    return opts.reduce((a, b) => (s.tokens[color][a] >= s.tokens[color][b] ? a : b));
  }

  // level 5: weighted scoring
  let best = opts[0];
  let bestScore = -Infinity;
  for (const i of opts) {
    const from = s.tokens[color][i];
    const to = target(i);
    let score = to / 4;
    if (wouldCapture(s, color, to)) score += 60;
    if (to === HOME) score += 45;
    if (from === -1) score += 32;
    if (to > LAST_TRACK && from <= LAST_TRACK) score += 25; // enters home column
    if (to <= LAST_TRACK) {
      const abs = absOf(color, to);
      if (SAFE.has(abs)) score += 18;
      if (threatenedAt(s, color, abs)) score -= 30 + to / 3;
      // blocking: sit just in front of an opponent's token to pressure it
      for (const oc of s.colors)
        if (oc !== color)
          for (const p of s.tokens[oc])
            if (p >= 0 && p <= LAST_TRACK) {
              const d = (absOf(oc, p) - abs + 52) % 52;
              if (d >= 1 && d <= 6) score += 6;
            }
    }
    if (from >= 0 && from <= LAST_TRACK && threatenedAt(s, color, absOf(color, from))) score += 22 + from / 3; // move out of danger
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
