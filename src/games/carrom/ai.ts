import type { AiLevel } from "@/lib/types";
import { BASE_X, BASE_Y, COIN_R, POCKETS, STRIKER_R, isForwardShot, type Coin, type CoinKind } from "./physics";

export interface Shot {
  x: number;
  angle: number;
  power: number; // 0..1
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const deg = (d: number) => (d * Math.PI) / 180;

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function blockers(coins: Coin[], ax: number, ay: number, bx: number, by: number, clearance: number, skip: number) {
  let n = 0;
  for (const c of coins) if (!c.pocketed && c.id !== skip && segDist(c.x, c.y, ax, ay, bx, by) < clearance) n++;
  return n;
}

function strikerFree(coins: Coin[], x: number, y: number) {
  return coins.every((c) => c.pocketed || Math.hypot(c.x - x, c.y - y) > COIN_R + STRIKER_R + 1);
}

interface Candidate extends Shot {
  score: number;
  cut: number;
}

/** Ghost-ball candidates: every target coin × pocket × baseline position. */
function candidates(coins: Coin[], targets: Coin[], seat: 0 | 1, positions = 13): Candidate[] {
  const y = BASE_Y[seat];
  const out: Candidate[] = [];
  for (const t of targets) {
    for (const [px, py] of POCKETS) {
      const toPocket = Math.hypot(px - t.x, py - t.y);
      const ux = (t.x - px) / toPocket;
      const uy = (t.y - py) / toPocket;
      const gx = t.x + ux * (COIN_R + STRIKER_R);
      const gy = t.y + uy * (COIN_R + STRIKER_R);
      for (let k = 0; k < positions; k++) {
        const x = BASE_X[0] + ((BASE_X[1] - BASE_X[0]) * k) / (positions - 1);
        if (!strikerFree(coins, x, y)) continue;
        const sx = gx - x;
        const sy = gy - y;
        const sd = Math.hypot(sx, sy);
        // cut angle between striker travel and coin→pocket direction
        const cos = (sx * -ux + sy * -uy) / sd;
        if (cos < 0.2) continue;
        if (!isForwardShot(seat, Math.atan2(sy, sx))) continue; // backward shots are fouls
        const cut = Math.acos(Math.min(1, cos));
        const block1 = blockers(coins, x, y, gx, gy, COIN_R + STRIKER_R - 1, t.id);
        const block2 = blockers(coins, t.x, t.y, px, py, COIN_R * 2 - 1, t.id);
        // a dead-straight hit sends the striker after the coin: mild penalty to avoid striker fouls
        const follow = cut < 0.12 && toPocket < 200 ? 0.6 : 0;
        const score = cos * 3 - sd / 900 - toPocket / 700 - block1 * 2.5 - block2 * 2 - follow;
        const power = Math.min(1, 0.2 + (sd * 0.6 + toPocket / Math.max(0.35, cos)) / 1250);
        out.push({ x, angle: Math.atan2(sy, sx), power, score, cut });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * 1 wide random error · 2 aims straight at the nearest coin · 3 coin-to-pocket alignment with jitter ·
 * 4 tight alignment with power scaling · 5 scores every coin/pocket/position and picks the best shot.
 */
export function chooseShot(coins: Coin[], seat: 0 | 1, own: CoinKind, level: AiLevel, queenAllowed: boolean): Shot {
  const y = BASE_Y[seat];
  const live = coins.filter((c) => !c.pocketed);
  const targets = live.filter((c) => c.kind === own || (queenAllowed && c.kind === "q"));
  const pool = targets.length ? targets : live;
  const forward = seat === 0 ? -Math.PI / 2 : Math.PI / 2;
  const freeX = () => {
    for (let i = 0; i < 30; i++) {
      const x = rand(BASE_X[0], BASE_X[1]);
      if (strikerFree(coins, x, y)) return x;
    }
    return (BASE_X[0] + BASE_X[1]) / 2;
  };

  if (level === 1 || !pool.length) {
    return { x: freeX(), angle: forward + rand(-deg(55), deg(55)), power: rand(0.35, 1) };
  }
  const legal = (shot: Shot): Shot => (isForwardShot(seat, shot.angle) ? shot : { ...shot, angle: forward + rand(-deg(30), deg(30)) });

  if (level === 2) {
    let x = freeX();
    const nearest = pool.reduce((a, b) => (Math.abs(a.y - y) + Math.abs(a.x - x) < Math.abs(b.y - y) + Math.abs(b.x - x) ? a : b));
    const tx = Math.min(BASE_X[1], Math.max(BASE_X[0], nearest.x));
    if (strikerFree(coins, tx, y)) x = tx;
    return legal({ x, angle: Math.atan2(nearest.y - y, nearest.x - x) + rand(-deg(7), deg(7)), power: rand(0.5, 0.75) });
  }

  const cands = candidates(coins, pool, seat, level >= 5 ? 21 : 13);
  if (!cands.length) return { x: freeX(), angle: forward + rand(-deg(20), deg(20)), power: 0.7 };

  if (level === 3) {
    const c = cands[Math.floor(Math.random() * Math.min(4, cands.length))];
    return legal({ x: c.x, angle: c.angle + rand(-deg(3.5), deg(3.5)), power: 0.68 + rand(-0.08, 0.08) });
  }
  if (level === 4) {
    const c = cands[Math.floor(Math.random() * Math.min(2, cands.length))];
    return legal({ x: c.x, angle: c.angle + rand(-deg(1.4), deg(1.4)), power: c.power + rand(-0.04, 0.04) });
  }
  // level 5: prefer queen when allowed and makeable, otherwise best score
  const best = cands[0];
  return legal({ x: best.x, angle: best.angle + rand(-deg(0.5), deg(0.5)), power: best.power });
}
