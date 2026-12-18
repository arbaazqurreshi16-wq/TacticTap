import type { AiLevel } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Original board: 24 spaces, 6 districts, 2 rail lines                 */
/* ------------------------------------------------------------------ */

export type SpaceKind = "launch" | "prop" | "rail" | "signal" | "fee" | "hold" | "plaza" | "gotohold";
export interface Space {
  kind: SpaceKind;
  name: string;
  group?: number; // district index for props
  price?: number;
  fee?: number;
}

export const GROUPS = [
  { name: "Dockside", tone: "#F5F5F5", ink: "#0A0A0A", upgrade: 50 },
  { name: "Old Town", tone: "#D4D4D4", ink: "#0A0A0A", upgrade: 50 },
  { name: "Greenbelt", tone: "#A3A3A3", ink: "#0A0A0A", upgrade: 100 },
  { name: "Harborfront", tone: "#737373", ink: "#F5F5F5", upgrade: 100 },
  { name: "Uptown", tone: "radial-gradient(circle,#D4D4D4 1.2px,#404040 1.6px) 0 0/6px 6px", ink: "#F5F5F5", upgrade: 150 },
  { name: "Crest", tone: "repeating-linear-gradient(45deg,#F5F5F5 0 2px,#0A0A0A 2px 6px)", ink: "#F5F5F5", upgrade: 150 },
];

export const SPACES: Space[] = [
  { kind: "launch", name: "Launch" },
  { kind: "prop", name: "Brickyard Row", group: 0, price: 60 },
  { kind: "signal", name: "Signal" },
  { kind: "prop", name: "Ferry Lane", group: 0, price: 70 },
  { kind: "rail", name: "North Rail", price: 200 },
  { kind: "prop", name: "Willow Court", group: 1, price: 100 },
  { kind: "hold", name: "Holding" },
  { kind: "prop", name: "Lantern Street", group: 1, price: 110 },
  { kind: "prop", name: "Clocktower Sq.", group: 1, price: 130 },
  { kind: "fee", name: "City Levy", fee: 100 },
  { kind: "prop", name: "Orchard Ave", group: 2, price: 150 },
  { kind: "prop", name: "Meadow Walk", group: 2, price: 170 },
  { kind: "plaza", name: "Plaza" },
  { kind: "prop", name: "Harbor View", group: 3, price: 190 },
  { kind: "signal", name: "Signal" },
  { kind: "prop", name: "Pier Terrace", group: 3, price: 210 },
  { kind: "rail", name: "South Rail", price: 200 },
  { kind: "prop", name: "Summit Drive", group: 4, price: 230 },
  { kind: "gotohold", name: "Go to Holding" },
  { kind: "prop", name: "Skyline Blvd", group: 4, price: 250 },
  { kind: "prop", name: "Gallery Row", group: 4, price: 270 },
  { kind: "fee", name: "Luxury Fee", fee: 75 },
  { kind: "prop", name: "Crown Heights", group: 5, price: 320 },
  { kind: "prop", name: "Beacon Point", group: 5, price: 360 },
];

export const HOLD_INDEX = 6;
export const LAUNCH_BONUS = 200;
export const HOLD_FEE = 50;
export const MAX_LEVEL = 4;
export const ROUND_LIMIT = 30;
const RENT_MULT = [1, 4, 10, 22, 34];

export const groupMembers = (g: number) => SPACES.map((s, i) => (s.kind === "prop" && s.group === g ? i : -1)).filter((i) => i >= 0);
export const RAILS = SPACES.map((s, i) => (s.kind === "rail" ? i : -1)).filter((i) => i >= 0);

/* ------------------------------------------------------------------ */
/* Original event cards                                                 */
/* ------------------------------------------------------------------ */

export type CardEffect =
  | { t: "cash"; amount: number }
  | { t: "perLevel"; amount: number }
  | { t: "move"; steps: number }
  | { t: "goto"; index: number }
  | { t: "toHold" }
  | { t: "fromEach"; amount: number }
  | { t: "toEach"; amount: number }
  | { t: "pass" }
  | { t: "nearestRail" };

export const CARDS: { text: string; effect: CardEffect }[] = [
  { text: "Street-festival permit refunded. Collect $50.", effect: { t: "cash", amount: 50 } },
  { text: "Your pitch wins a neighbourhood grant. Collect $100.", effect: { t: "cash", amount: 100 } },
  { text: "Parking ticket on Lantern Street. Pay $40.", effect: { t: "cash", amount: -40 } },
  { text: "Roof inspections: pay $25 for every upgrade you own.", effect: { t: "perLevel", amount: 25 } },
  { text: "Catch the express back to Launch. Collect $200.", effect: { t: "goto", index: 0 } },
  { text: "Random audit! Report straight to Holding.", effect: { t: "toHold" } },
  { text: "Tailwind on your bike. Advance 3 spaces.", effect: { t: "move", steps: 3 } },
  { text: "Road works detour. Move back 2 spaces.", effect: { t: "move", steps: -2 } },
  { text: "Community fund dividend: every player pays you $20.", effect: { t: "fromEach", amount: 20 } },
  { text: "You host the block party: pay each player $15.", effect: { t: "toEach", amount: 15 } },
  { text: "Keep this Release Pass to leave Holding for free.", effect: { t: "pass" } },
  { text: "Phone plan overage. Pay $60.", effect: { t: "cash", amount: -60 } },
  { text: "Hop on the nearest rail line.", effect: { t: "nearestRail" } },
  { text: "Sold your old bike online. Collect $35.", effect: { t: "cash", amount: 35 } },
];

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */

export interface PGPlayer {
  cash: number;
  pos: number;
  inHold: boolean;
  holdTries: number;
  passes: number;
  bankrupt: boolean;
}

export interface Trade {
  from: number; // buyer seat
  to: number; // owner seat
  space: number;
  price: number;
}

export interface PGState {
  players: PGPlayer[];
  owner: (number | null)[];
  level: number[];
  turn: number;
  phase: "roll" | "buy" | "manage" | "over";
  dice: [number, number] | null;
  doubles: number;
  turns: number; // completed turns
  log: string[];
  winner: number | null;
  trade: Trade | null;
  /** a trade was already proposed this turn */
  tradeAsked?: boolean;
  card: string | null;
  deck: number[];
  rollId: number;
}

export function initialPG(players: number, rand: () => number): PGState {
  const deck = CARDS.map((_, i) => i).sort(() => rand() - 0.5);
  return {
    players: Array.from({ length: players }, () => ({ cash: 1500, pos: 0, inHold: false, holdTries: 0, passes: 0, bankrupt: false })),
    owner: SPACES.map(() => null),
    level: SPACES.map(() => 0),
    turn: 0,
    phase: "roll",
    dice: null,
    doubles: 0,
    turns: 0,
    log: ["Everyone starts with $1,500. Roll to begin."],
    winner: null,
    trade: null,
    card: null,
    deck,
    rollId: 0,
  };
}

export const round = (s: PGState) => Math.floor(s.turns / s.players.length) + 1;

export function ownsSet(s: PGState, seat: number, g: number) {
  return groupMembers(g).every((i) => s.owner[i] === seat);
}

export function rentOf(s: PGState, i: number, diceTotal = 7): number {
  const sp = SPACES[i];
  const o = s.owner[i];
  if (o === null) return 0;
  if (sp.kind === "rail") {
    const n = RAILS.filter((r) => s.owner[r] === o).length;
    return 25 * 2 ** (n - 1) + (diceTotal > 9 ? 0 : 0);
  }
  if (sp.kind !== "prop") return 0;
  const base = Math.max(4, Math.round(sp.price! * 0.08));
  const lvl = s.level[i];
  if (lvl === 0 && ownsSet(s, o, sp.group!)) return base * 2;
  return base * RENT_MULT[lvl];
}

export function netWorth(s: PGState, seat: number) {
  let w = s.players[seat].cash;
  s.owner.forEach((o, i) => {
    if (o !== seat) return;
    w += SPACES[i].price ?? 0;
    if (SPACES[i].group !== undefined) w += s.level[i] * GROUPS[SPACES[i].group!].upgrade;
  });
  return w;
}

export function canUpgrade(s: PGState, seat: number, i: number) {
  const sp = SPACES[i];
  if (sp.kind !== "prop" || s.owner[i] !== seat || s.level[i] >= MAX_LEVEL) return false;
  if (!ownsSet(s, seat, sp.group!)) return false;
  const min = Math.min(...groupMembers(sp.group!).map((j) => s.level[j]));
  return s.level[i] === min && s.players[seat].cash >= GROUPS[sp.group!].upgrade;
}

/* ------------------------------------------------------------------ */
/* Transitions (pure)                                                   */
/* ------------------------------------------------------------------ */

type Names = string[];

function clone(s: PGState): PGState {
  return { ...s, players: s.players.map((p) => ({ ...p })), owner: s.owner.slice(), level: s.level.slice(), log: s.log.slice(-7) };
}

const addLog = (s: PGState, line: string) => {
  s.log = [...s.log.slice(-7), line];
};

/** Raise cash by selling upgrades then property back to the bank at half value. */
function liquidate(s: PGState, seat: number, names: Names) {
  const p = s.players[seat];
  while (p.cash < 0) {
    const up = s.owner
      .map((o, i) => (o === seat && s.level[i] > 0 ? i : -1))
      .filter((i) => i >= 0)
      .sort((a, b) => s.level[b] - s.level[a])[0];
    if (up !== undefined) {
      s.level[up] -= 1;
      p.cash += GROUPS[SPACES[up].group!].upgrade / 2;
      addLog(s, `${names[seat]} sold an upgrade on ${SPACES[up].name}.`);
      continue;
    }
    const prop = s.owner
      .map((o, i) => (o === seat ? i : -1))
      .filter((i) => i >= 0)
      .sort((a, b) => (SPACES[a].price ?? 0) - (SPACES[b].price ?? 0))[0];
    if (prop === undefined) break;
    s.owner[prop] = null;
    p.cash += Math.floor((SPACES[prop].price ?? 0) / 2);
    addLog(s, `${names[seat]} sold ${SPACES[prop].name} to the bank.`);
  }
}

/** Move money; handles liquidation and bankruptcy. `to` null = bank. */
function pay(s: PGState, from: number, to: number | null, amount: number, names: Names) {
  const p = s.players[from];
  p.cash -= amount;
  if (p.cash < 0) liquidate(s, from, names);
  let paid = amount;
  if (p.cash < 0) {
    paid = amount + p.cash;
    p.cash = 0;
    p.bankrupt = true;
    s.owner = s.owner.map((o) => (o === from ? null : o));
    s.level = s.level.map((l, i) => (s.owner[i] === null ? 0 : l));
    addLog(s, `${names[from]} is bankrupt!`);
  }
  if (to !== null) s.players[to].cash += Math.max(0, paid);
}

function checkOver(s: PGState) {
  const alive = s.players.map((p, i) => (p.bankrupt ? -1 : i)).filter((i) => i >= 0);
  if (alive.length <= 1) {
    s.phase = "over";
    s.winner = alive[0] ?? null;
    return true;
  }
  return false;
}

function sendToHold(s: PGState, seat: number, names: Names) {
  const p = s.players[seat];
  p.pos = HOLD_INDEX;
  p.inHold = true;
  p.holdTries = 0;
  s.doubles = 0;
  addLog(s, `${names[seat]} goes to Holding.`);
}

function advance(s: PGState, seat: number, steps: number, names: Names) {
  const p = s.players[seat];
  const to = (p.pos + steps + SPACES.length) % SPACES.length;
  if (steps > 0 && to < p.pos) {
    p.cash += LAUNCH_BONUS;
    addLog(s, `${names[seat]} passed Launch: +$${LAUNCH_BONUS}.`);
  }
  p.pos = to;
}

/** Resolve the space the current player landed on. Sets phase to buy or manage. */
function land(s: PGState, names: Names, diceTotal: number, depth = 0) {
  const seat = s.turn;
  const p = s.players[seat];
  const sp = SPACES[p.pos];
  s.phase = "manage";
  switch (sp.kind) {
    case "prop":
    case "rail": {
      const o = s.owner[p.pos];
      if (o === null) {
        s.phase = "buy";
        addLog(s, `${names[seat]} landed on ${sp.name} ($${sp.price}).`);
      } else if (o !== seat && !s.players[o].bankrupt) {
        const rent = rentOf(s, p.pos, diceTotal);
        addLog(s, `${names[seat]} pays $${rent} rent to ${names[o]}.`);
        pay(s, seat, o, rent, names);
      }
      break;
    }
    case "fee":
      addLog(s, `${names[seat]} pays the ${sp.name}: $${sp.fee}.`);
      pay(s, seat, null, sp.fee!, names);
      break;
    case "gotohold":
      sendToHold(s, seat, names);
      break;
    case "signal": {
      if (depth > 2) break;
      const idx = s.deck[0];
      s.deck = [...s.deck.slice(1), idx];
      const card = CARDS[idx];
      s.card = card.text;
      addLog(s, `Signal: ${card.text}`);
      const e = card.effect;
      if (e.t === "cash") {
        if (e.amount >= 0) p.cash += e.amount;
        else pay(s, seat, null, -e.amount, names);
      } else if (e.t === "perLevel") {
        const lv = s.owner.reduce<number>((sum, o, i) => sum + (o === seat ? s.level[i] : 0), 0);
        if (lv) pay(s, seat, null, lv * e.amount, names);
      } else if (e.t === "move") {
        advance(s, seat, e.steps, names);
        land(s, names, diceTotal, depth + 1);
      } else if (e.t === "goto") {
        advance(s, seat, (e.index - p.pos + SPACES.length) % SPACES.length || SPACES.length, names);
        land(s, names, diceTotal, depth + 1);
      } else if (e.t === "toHold") sendToHold(s, seat, names);
      else if (e.t === "fromEach") s.players.forEach((o, i) => i !== seat && !o.bankrupt && pay(s, i, seat, e.amount, names));
      else if (e.t === "toEach") s.players.forEach((o, i) => i !== seat && !o.bankrupt && pay(s, seat, i, e.amount, names));
      else if (e.t === "pass") p.passes += 1;
      else if (e.t === "nearestRail") {
        const next = RAILS.map((r) => (r - p.pos + SPACES.length) % SPACES.length).sort((a, b) => a - b)[0];
        advance(s, seat, next || SPACES.length, names);
        land(s, names, diceTotal, depth + 1);
      }
      break;
    }
    default:
      break;
  }
  if (p.bankrupt) s.phase = "manage";
  checkOver(s);
}

export function rollDice(prev: PGState, d1: number, d2: number, names: Names): PGState {
  const s = clone(prev);
  const seat = s.turn;
  const p = s.players[seat];
  s.dice = [d1, d2];
  s.card = null;
  s.rollId += 1;
  const dbl = d1 === d2;
  addLog(s, `${names[seat]} rolled ${d1} + ${d2}${dbl ? " (doubles)" : ""}.`);
  if (p.inHold) {
    if (dbl) {
      p.inHold = false;
      p.holdTries = 0;
      addLog(s, `${names[seat]} rolled out of Holding.`);
    } else {
      p.holdTries += 1;
      if (p.holdTries >= 3) {
        addLog(s, `${names[seat]} pays $${HOLD_FEE} after three tries.`);
        pay(s, seat, null, HOLD_FEE, names);
        p.inHold = false;
        p.holdTries = 0;
        if (checkOver(s) || p.bankrupt) return (s.phase = s.phase === "over" ? "over" : "manage"), s;
      } else {
        s.phase = "manage";
        return s;
      }
    }
    s.doubles = 0; // no extra roll after leaving Holding
    advance(s, seat, d1 + d2, names);
    land(s, names, d1 + d2);
    if (s.phase !== "over" && s.phase !== "buy") s.phase = "manage";
    return s;
  }
  if (dbl) {
    s.doubles += 1;
    if (s.doubles >= 3) {
      sendToHold(s, seat, names);
      s.phase = "manage";
      return s;
    }
  } else s.doubles = 0;
  advance(s, seat, d1 + d2, names);
  land(s, names, d1 + d2);
  return s;
}

export function leaveHold(prev: PGState, usePass: boolean, names: Names): PGState {
  const s = clone(prev);
  const p = s.players[s.turn];
  if (usePass && p.passes > 0) {
    p.passes -= 1;
    addLog(s, `${names[s.turn]} used a Release Pass.`);
  } else {
    pay(s, s.turn, null, HOLD_FEE, names);
    addLog(s, `${names[s.turn]} paid $${HOLD_FEE} to leave Holding.`);
  }
  p.inHold = false;
  p.holdTries = 0;
  checkOver(s);
  return s;
}

export function buy(prev: PGState, accept: boolean, names: Names): PGState {
  const s = clone(prev);
  const seat = s.turn;
  const p = s.players[seat];
  const sp = SPACES[p.pos];
  if (accept && s.owner[p.pos] === null && p.cash >= (sp.price ?? 0)) {
    p.cash -= sp.price!;
    s.owner[p.pos] = seat;
    addLog(s, `${names[seat]} bought ${sp.name} for $${sp.price}.`);
  } else addLog(s, `${names[seat]} passed on ${sp.name}.`);
  s.phase = "manage";
  return s;
}

export function upgrade(prev: PGState, i: number, names: Names): PGState {
  if (!canUpgrade(prev, prev.turn, i)) return prev;
  const s = clone(prev);
  const cost = GROUPS[SPACES[i].group!].upgrade;
  s.players[s.turn].cash -= cost;
  s.level[i] += 1;
  addLog(s, `${names[s.turn]} upgraded ${SPACES[i].name} to level ${s.level[i]} ($${cost}).`);
  return s;
}

export function endTurn(prev: PGState, names: Names): PGState {
  const s = clone(prev);
  const extra = s.dice && s.dice[0] === s.dice[1] && s.doubles > 0 && !s.players[s.turn].inHold && !s.players[s.turn].bankrupt;
  s.trade = null;
  s.tradeAsked = false;
  if (extra) {
    s.phase = "roll";
    addLog(s, `${names[s.turn]} rolls again (doubles).`);
    return s;
  }
  s.doubles = 0;
  s.dice = null;
  s.turns += 1;
  if (Math.floor(s.turns / s.players.length) >= ROUND_LIMIT) {
    s.phase = "over";
    const worth = s.players.map((p, i) => (p.bankrupt ? -1 : netWorth(s, i)));
    s.winner = worth.indexOf(Math.max(...worth));
    addLog(s, `Round limit reached. ${names[s.winner]} has the highest net worth.`);
    return s;
  }
  let next = s.turn;
  do next = (next + 1) % s.players.length;
  while (s.players[next].bankrupt);
  s.turn = next;
  s.phase = "roll";
  return s;
}

export function settleTrade(prev: PGState, accept: boolean, names: Names): PGState {
  const s = clone(prev);
  const t = s.trade;
  s.trade = null;
  s.tradeAsked = true;
  if (!t) return s;
  if (accept && s.owner[t.space] === t.to && s.players[t.from].cash >= t.price) {
    s.players[t.from].cash -= t.price;
    s.players[t.to].cash += t.price;
    s.owner[t.space] = t.from;
    addLog(s, `${names[t.to]} sold ${SPACES[t.space].name} to ${names[t.from]} for $${t.price}.`);
  } else addLog(s, `${names[t.to]} declined the offer for ${SPACES[t.space].name}.`);
  return s;
}

/* ------------------------------------------------------------------ */
/* Computer players                                                     */
/* ------------------------------------------------------------------ */

/** Highest rent the opponents could charge right now: a reserve to keep in hand. */
function dangerReserve(s: PGState, seat: number) {
  let max = 0;
  s.owner.forEach((o, i) => {
    if (o !== null && o !== seat) max = Math.max(max, rentOf(s, i));
  });
  return max;
}

/**
 * Buy decision. 1 random · 2 price under $200 · 3 keeps >30% cash buffer ·
 * 4 builds toward sets · 5 return-on-investment with a danger-aware reserve.
 */
export function aiWantsToBuy(s: PGState, level: AiLevel, rand: () => number): boolean {
  const seat = s.turn;
  const p = s.players[seat];
  const i = p.pos;
  const sp = SPACES[i];
  const price = sp.price ?? 0;
  if (p.cash < price) return false;
  switch (level) {
    case 1:
      return rand() < 0.5;
    case 2:
      return price < 200;
    case 3:
      return p.cash - price >= p.cash * 0.3;
    case 4: {
      const g = sp.group;
      const others = g === undefined ? RAILS.filter((r) => r !== i) : groupMembers(g).filter((j) => j !== i);
      const blocked = others.some((j) => s.owner[j] !== null && s.owner[j] !== seat);
      const extends_ = others.some((j) => s.owner[j] === seat);
      return p.cash - price >= 150 && (extends_ || !blocked || price <= 120);
    }
    case 5: {
      const reserve = Math.max(120, dangerReserve(s, seat) * 0.8);
      if (p.cash - price < reserve) return false;
      const g = sp.group;
      const others = g === undefined ? RAILS.filter((r) => r !== i) : groupMembers(g).filter((j) => j !== i);
      const mine = others.filter((j) => s.owner[j] === seat).length;
      const theirs = others.filter((j) => s.owner[j] !== null && s.owner[j] !== seat);
      const completes = mine === others.length;
      const blocksRival = theirs.length === others.length && new Set(theirs.map((j) => s.owner[j])).size === 1;
      const roi = (sp.kind === "rail" ? 50 : Math.round(price * 0.08) * 6) / price;
      return completes || blocksRival || roi > 0.35 || mine > 0 || p.cash - price > 500;
    }
  }
}

/** Upgrades to perform this turn (levels 4–5 build; 5 keeps a smarter reserve). */
export function aiUpgrades(s: PGState, level: AiLevel): number[] {
  if (level < 4) return [];
  const seat = s.turn;
  const reserve = level === 5 ? Math.max(100, dangerReserve(s, seat) * 0.7) : 150;
  const out: number[] = [];
  let cur = s;
  for (let k = 0; k < 8; k++) {
    const opts = SPACES.map((_, i) => i).filter((i) => canUpgrade(cur, seat, i) && cur.players[seat].cash - GROUPS[SPACES[i].group!].upgrade >= reserve);
    if (!opts.length) break;
    // level 5: best rent gain per dollar; level 4: cheapest first
    const pickI =
      level === 5
        ? opts.sort((a, b) => {
            const gain = (i: number) => (Math.max(4, Math.round(SPACES[i].price! * 0.08)) * (RENT_MULT[cur.level[i] + 1] - RENT_MULT[cur.level[i]])) / GROUPS[SPACES[i].group!].upgrade;
            return gain(b) - gain(a);
          })[0]
        : opts.sort((a, b) => GROUPS[SPACES[a].group!].upgrade - GROUPS[SPACES[b].group!].upgrade)[0];
    out.push(pickI);
    cur = { ...cur, players: cur.players.map((p, j) => (j === seat ? { ...p, cash: p.cash - GROUPS[SPACES[pickI].group!].upgrade } : p)), level: cur.level.map((l, j) => (j === pickI ? l + 1 : l)) };
  }
  return out;
}

/** Level 5 only: offer to buy the one property that completes a district. */
export function aiTradeOffer(s: PGState): Trade | null {
  if (s.tradeAsked) return null;
  const seat = s.turn;
  const p = s.players[seat];
  for (let g = 0; g < GROUPS.length; g++) {
    const members = groupMembers(g);
    const missing = members.filter((i) => s.owner[i] !== seat);
    if (missing.length !== 1) continue;
    const i = missing[0];
    const o = s.owner[i];
    if (o === null || s.players[o].bankrupt || s.level[i] > 0) continue;
    const price = Math.round((SPACES[i].price! * 1.6) / 10) * 10;
    if (p.cash - price < 200) continue;
    return { from: seat, to: o, space: i, price };
  }
  return null;
}

/** How a computer owner responds to an offer. */
export function aiAcceptsTrade(s: PGState, t: Trade, level: AiLevel): boolean {
  const g = SPACES[t.space].group!;
  const holdsOthers = groupMembers(g).some((j) => j !== t.space && s.owner[j] === t.to);
  if (holdsOthers) return false;
  const need = level >= 4 ? 1.5 : 1.3;
  return t.price >= SPACES[t.space].price! * need;
}
