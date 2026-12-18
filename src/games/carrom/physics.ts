import Matter from "matter-js";

export const SIZE = 600; // playing surface, logical px
export const COIN_R = 12;
export const STRIKER_R = 16;
export const POCKET_R = 23;
export const POCKETS: [number, number][] = [
  [POCKET_R + 2, POCKET_R + 2],
  [SIZE - POCKET_R - 2, POCKET_R + 2],
  [POCKET_R + 2, SIZE - POCKET_R - 2],
  [SIZE - POCKET_R - 2, SIZE - POCKET_R - 2],
];
export const BASE_Y = [SIZE - 86, 86]; // baseline y for player 0 (bottom) and 1 (top)
export const BASE_X: [number, number] = [118, SIZE - 118];
export const MAX_SPEED = 26;

/**
 * Shots must travel forward, away from the shooter's own baseline. A small sideways tolerance is
 * allowed; anything flatter or pointing back toward the shooter's edge is an illegal (foul) shot.
 */
export const MIN_FORWARD = 0.08;
export function isForwardShot(seat: 0 | 1, angle: number) {
  const forward = seat === 0 ? -Math.sin(angle) : Math.sin(angle);
  return forward >= MIN_FORWARD;
}
export const onBaseline = (x: number) => x >= BASE_X[0] - 0.5 && x <= BASE_X[1] + 0.5;

export type CoinKind = "w" | "b" | "q";
export interface Coin {
  id: number;
  kind: CoinKind;
  x: number;
  y: number;
  pocketed: boolean;
}

export function initialCoins(): Coin[] {
  const c = SIZE / 2;
  const coins: Coin[] = [{ id: 0, kind: "q", x: c, y: c, pocketed: false }];
  const d = COIN_R * 2 + 0.6;
  let id = 1;
  // inner ring of 6 (alternating)
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    coins.push({ id: id++, kind: i % 2 ? "b" : "w", x: c + Math.cos(a) * d, y: c + Math.sin(a) * d, pocketed: false });
  }
  // outer ring of 12: hexagon vertices + edge midpoints
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI / 6) * i - Math.PI / 2;
    const r = i % 2 === 0 ? 2 * d : Math.sqrt(3) * d;
    coins.push({ id: id++, kind: i % 2 ? "w" : "b", x: c + Math.cos(a) * r, y: c + Math.sin(a) * r, pocketed: false });
  }
  return coins;
}

export interface StepEvents {
  pocketed: number[]; // coin ids
  strikerPocketed: boolean;
}

/** Thin wrapper over a Matter.js world with zero gravity, cushions and pocket detection. */
export class CarromSim {
  engine: Matter.Engine;
  coins = new Map<number, Matter.Body>();
  striker: Matter.Body;
  strikerLive = false;
  onHit?: (intensity: number) => void;
  private lastHit = 0;

  constructor() {
    const engine = Matter.Engine.create({ gravity: { x: 0, y: 0, scale: 0 }, positionIterations: 10, velocityIterations: 8 });
    this.engine = engine;
    const t = 200;
    const wall = (x: number, y: number, w: number, h: number) => Matter.Bodies.rectangle(x, y, w, h, { isStatic: true, restitution: 0.75, friction: 0, label: "wall" });
    Matter.Composite.add(engine.world, [
      wall(SIZE / 2, -t / 2, SIZE + 2 * t, t),
      wall(SIZE / 2, SIZE + t / 2, SIZE + 2 * t, t),
      wall(-t / 2, SIZE / 2, t, SIZE + 2 * t),
      wall(SIZE + t / 2, SIZE / 2, t, SIZE + 2 * t),
    ]);
    this.striker = Matter.Bodies.circle(SIZE / 2, BASE_Y[0], STRIKER_R, { restitution: 0.85, friction: 0.01, frictionAir: 0.022, density: 0.0035, label: "striker" });
    Matter.Events.on(engine, "collisionStart", (ev) => {
      const now = performance.now();
      if (now - this.lastHit < 40) return;
      for (const p of ev.pairs) {
        const rel = Matter.Vector.magnitude(Matter.Vector.sub(p.bodyA.velocity, p.bodyB.velocity));
        if (rel > 1.2) {
          this.lastHit = now;
          this.onHit?.(Math.min(1, rel / 18));
          break;
        }
      }
    });
  }

  setCoins(coins: Coin[]) {
    for (const b of this.coins.values()) Matter.Composite.remove(this.engine.world, b);
    this.coins.clear();
    for (const c of coins) {
      if (c.pocketed) continue;
      const b = Matter.Bodies.circle(c.x, c.y, COIN_R, { restitution: 0.88, friction: 0.01, frictionAir: 0.026, density: 0.0016, label: `coin-${c.id}` });
      this.coins.set(c.id, b);
      Matter.Composite.add(this.engine.world, b);
    }
  }

  shoot(x: number, y: number, angle: number, power: number) {
    if (!this.strikerLive) Matter.Composite.add(this.engine.world, this.striker);
    this.strikerLive = true;
    Matter.Body.setPosition(this.striker, { x, y });
    Matter.Body.setAngularVelocity(this.striker, 0);
    const v = Math.max(0.05, Math.min(1, power)) * MAX_SPEED;
    Matter.Body.setVelocity(this.striker, { x: Math.cos(angle) * v, y: Math.sin(angle) * v });
  }

  removeStriker() {
    if (this.strikerLive) Matter.Composite.remove(this.engine.world, this.striker);
    this.strikerLive = false;
  }

  /** Advance one frame (with sub-steps to avoid tunnelling). */
  step(): StepEvents {
    const ev: StepEvents = { pocketed: [], strikerPocketed: false };
    for (let i = 0; i < 4; i++) {
      Matter.Engine.update(this.engine, 1000 / 240);
      for (const [id, b] of this.coins) {
        if (inPocket(b.position.x, b.position.y)) {
          Matter.Composite.remove(this.engine.world, b);
          this.coins.delete(id);
          ev.pocketed.push(id);
        }
      }
      if (this.strikerLive && inPocket(this.striker.position.x, this.striker.position.y)) {
        ev.strikerPocketed = true;
        this.removeStriker();
      }
    }
    return ev;
  }

  settled() {
    const slow = (b: Matter.Body) => b.speed < 0.06;
    for (const b of this.coins.values()) if (!slow(b)) return false;
    return !this.strikerLive || slow(this.striker);
  }

  positions(): Map<number, { x: number; y: number }> {
    const m = new Map<number, { x: number; y: number }>();
    for (const [id, b] of this.coins) m.set(id, { x: b.position.x, y: b.position.y });
    return m;
  }
}

export function inPocket(x: number, y: number) {
  return POCKETS.some(([px, py]) => Math.hypot(px - x, py - y) < POCKET_R - 2);
}

/** Find a free spot near the centre for a returned coin. */
export function freeSpot(coins: Coin[], r = COIN_R): { x: number; y: number } {
  const c = SIZE / 2;
  for (let ring = 0; ring < 12; ring++) {
    const steps = Math.max(1, ring * 6);
    for (let k = 0; k < steps; k++) {
      const a = (2 * Math.PI * k) / steps;
      const x = c + Math.cos(a) * ring * (2 * r + 1);
      const y = c + Math.sin(a) * ring * (2 * r + 1);
      if (coins.every((o) => o.pocketed || Math.hypot(o.x - x, o.y - y) > 2 * r + 0.5)) return { x, y };
    }
  }
  return { x: c, y: c };
}
