import type { AiLevel } from "@/lib/types";
import { rng, shuffle } from "@/lib/util";
import { TAGS_OF, WORD_BANK } from "./words";

export type Team = "a" | "b";
export type Role = "a" | "b" | "n" | "x"; // team A, team B, neutral, hazard

export interface Clue {
  word: string;
  count: number;
}

export interface CipherState {
  words: string[];
  key: Role[];
  revealed: boolean[];
  revealedBy: (Team | null)[];
  turn: Team;
  phase: "clue" | "guess" | "over";
  clue: Clue | null;
  guessesLeft: number;
  winner: Team | null;
  reason: string;
  history: { team: Team; clue: Clue; guesses: string[] }[];
  turnId: number;
  guesses: number;
}

export const TEAM_NAME: Record<Team, string> = { a: "Amber", b: "Teal" };
export const other = (t: Team): Team => (t === "a" ? "b" : "a");

export function newBoard(seed: number): CipherState {
  const r = rng(seed || 1);
  const words = shuffle(WORD_BANK, r)
    .slice(0, 25)
    .map((w) => w.word);
  const key = shuffle<Role>([...Array(9).fill("a"), ...Array(8).fill("b"), ...Array(7).fill("n"), "x"], r);
  return {
    words,
    key,
    revealed: Array(25).fill(false),
    revealedBy: Array(25).fill(null),
    turn: "a",
    phase: "clue",
    clue: null,
    guessesLeft: 0,
    winner: null,
    reason: "",
    history: [],
    turnId: 1,
    guesses: 0,
  };
}

export const remaining = (s: CipherState, t: Team) => s.key.filter((k, i) => k === t && !s.revealed[i]).length;

export function validateClue(s: CipherState, word: string): string | null {
  const w = word.trim().toUpperCase();
  if (!/^[A-Z]{2,20}$/.test(w)) return "Use one word, letters only.";
  for (let i = 0; i < 25; i++) {
    if (s.revealed[i]) continue;
    const b = s.words[i];
    if (w === b || w.includes(b) || b.includes(w)) return "The clue can't match or contain a word on the board.";
  }
  return null;
}

export function giveClue(prev: CipherState, clue: Clue): CipherState {
  return { ...prev, clue: { word: clue.word.toUpperCase(), count: clue.count }, phase: "guess", guessesLeft: clue.count === 0 ? 25 : clue.count + 1, history: [...prev.history, { team: prev.turn, clue, guesses: [] }] };
}

export function endTurn(prev: CipherState): CipherState {
  if (prev.phase === "over") return prev;
  return { ...prev, turn: other(prev.turn), phase: "clue", clue: null, guessesLeft: 0, turnId: prev.turnId + 1 };
}

export function guess(prev: CipherState, i: number): { state: CipherState; role: Role } {
  const role = prev.key[i];
  const t = prev.turn;
  const revealed = prev.revealed.slice();
  const revealedBy = prev.revealedBy.slice();
  revealed[i] = true;
  revealedBy[i] = t;
  const history = prev.history.slice();
  const last = history[history.length - 1];
  if (last) history[history.length - 1] = { ...last, guesses: [...last.guesses, prev.words[i]] };
  let s: CipherState = { ...prev, revealed, revealedBy, history, guesses: prev.guesses + 1 };
  if (role === "x") return { state: { ...s, phase: "over", winner: other(t), reason: `${TEAM_NAME[t]} revealed the hazard card` }, role };
  if (remaining(s, "a") === 0) return { state: { ...s, phase: "over", winner: "a", reason: "Amber found all their words" }, role };
  if (remaining(s, "b") === 0) return { state: { ...s, phase: "over", winner: "b", reason: "Teal found all their words" }, role };
  if (role === t) {
    s = { ...s, guessesLeft: s.guessesLeft - 1 };
    if (s.guessesLeft <= 0) s = endTurn(s);
    return { state: s, role };
  }
  return { state: endTurn(s), role };
}

/* ------------------------------------------------------------------ */
/* Computer spymaster & guesser using category tags                     */
/* ------------------------------------------------------------------ */

function tagStats(s: CipherState, team: Team) {
  const stats = new Map<string, { own: number; opp: number; neutral: number; hazard: number }>();
  s.words.forEach((w, i) => {
    if (s.revealed[i]) return;
    for (const tag of TAGS_OF.get(w) ?? []) {
      const st = stats.get(tag) ?? { own: 0, opp: 0, neutral: 0, hazard: 0 };
      const k = s.key[i];
      if (k === team) st.own++;
      else if (k === "x") st.hazard++;
      else if (k === "n") st.neutral++;
      else st.opp++;
      stats.set(tag, st);
    }
  });
  return stats;
}

const rand = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/**
 * Level 1 random one-word clue · 2 strongest tag of a random own word (max 2) · 3 best own-vs-opponent link ·
 * 4 avoids hazard tags · 5 highest weighted multi-word link avoiding hazard and opponent words.
 */
export function aiClue(s: CipherState, level: AiLevel): Clue {
  const team = s.turn;
  const own = s.words.filter((_, i) => !s.revealed[i] && s.key[i] === team);
  const stats = tagStats(s, team);
  const legal = (tag: string) => validateClue(s, tag) === null;
  if (level <= 2 || stats.size === 0) {
    const w = rand(own);
    const tags = (TAGS_OF.get(w) ?? []).filter(legal);
    if (!tags.length) return { word: "HINT", count: 1 };
    if (level === 1) return { word: rand(tags), count: 1 };
    const best = tags.reduce((a, b) => ((stats.get(a)?.own ?? 0) >= (stats.get(b)?.own ?? 0) ? a : b));
    return { word: best, count: Math.min(2, stats.get(best)?.own ?? 1) };
  }
  let bestTag = "";
  let bestScore = -Infinity;
  for (const [tag, st] of stats) {
    if (!legal(tag) || st.own === 0) continue;
    let score: number;
    if (level === 3) score = st.own - st.opp;
    else if (level === 4) score = st.hazard ? -Infinity : st.own - st.opp - 0.5 * st.neutral;
    else score = st.own * 1.5 - st.opp * 1.3 - st.neutral * 0.45 - st.hazard * 10 + (st.opp + st.neutral === 0 ? 0.6 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestTag = tag;
    }
  }
  if (!bestTag) return aiClue(s, 2);
  const st = stats.get(bestTag)!;
  return { word: bestTag, count: st.own };
}

/** Pick the next card to reveal for a clue, or -1 to stop. `memory` = tags from earlier unfinished clues. */
export function aiGuess(s: CipherState, level: AiLevel, guessedThisTurn: number, memory: string[] = []): number {
  const open = s.words.map((_, i) => i).filter((i) => !s.revealed[i]);
  if (!open.length || !s.clue) return -1;
  const tag = s.clue.word;
  const matches = open.filter((i) => (TAGS_OF.get(s.words[i]) ?? []).includes(tag));
  const limit = level === 1 ? 1 : level === 2 ? Math.min(2, s.clue.count) : s.clue.count;
  if (guessedThisTurn >= limit) {
    // level 5 uses the bonus guess on a word linked to an earlier clue
    if (level === 5 && guessedThisTurn === s.clue.count && memory.length) {
      const extra = open.filter((i) => (TAGS_OF.get(s.words[i]) ?? []).some((t) => memory.includes(t)));
      if (extra.length) return extra[0];
    }
    return -1;
  }
  if (level === 1) return rand(open);
  if (!matches.length) return level <= 3 ? rand(open) : -1;
  if (level <= 3) return rand(matches);
  // levels 4–5: most specific words first (fewer tags = clearer link)
  return matches.sort((a, b) => (TAGS_OF.get(s.words[a])?.length ?? 9) - (TAGS_OF.get(s.words[b])?.length ?? 9))[0];
}
