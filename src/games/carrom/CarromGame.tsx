"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useShell } from "@/components/GameShell";
import { useSyncedState } from "@/lib/multiplayer/net";
import type { MatchResult } from "@/lib/types";
import { cx } from "@/lib/util";
import { chooseShot } from "./ai";
import { BASE_X, BASE_Y, CarromSim, COIN_R, POCKETS, POCKET_R, SIZE, STRIKER_R, freeSpot, initialCoins, isForwardShot, onBaseline, type Coin, type CoinKind } from "./physics";

interface CarromState {
  coins: Coin[];
  turn: 0 | 1;
  scores: [number, number];
  fouls: [number, number];
  queen: "board" | "pending" | "covered";
  queenBy: number | null;
  shots: number;
  over: boolean;
  winner: number | null;
  msg: string;
  lastShot: { id: number; x: number; angle: number; power: number } | null;
}

const OWN: CoinKind[] = ["w", "b"];
const M = 22; // frame margin
const VIEW = SIZE + M * 2;

function initial(): CarromState {
  return { coins: initialCoins(), turn: 0, scores: [0, 0], fouls: [0, 0], queen: "board", queenBy: null, shots: 0, over: false, winner: null, msg: "White breaks. Drag anywhere on the board to aim.", lastShot: null };
}

/** Apply the outcome of a settled shot. Pure, so every client computes the same result. */
function resolveShot(s: CarromState, pocketed: number[], strikerPocketed: boolean, positions: Map<number, { x: number; y: number }>, names: string[]): CarromState {
  const t = s.turn;
  const own = OWN[t];
  const opp = OWN[1 - t];
  let coins = s.coins.map((c) => (pocketed.includes(c.id) ? { ...c, pocketed: true } : positions.has(c.id) ? { ...c, ...positions.get(c.id)! } : c));
  const scores: [number, number] = [...s.scores];
  const fouls: [number, number] = [...s.fouls];
  const byId = new Map(s.coins.map((c) => [c.id, c]));
  const ownIn = pocketed.filter((id) => byId.get(id)?.kind === own).length;
  const oppIn = pocketed.filter((id) => byId.get(id)?.kind === opp).length;
  const queenIn = pocketed.some((id) => byId.get(id)?.kind === "q");
  let queen = s.queen;
  let queenBy = s.queenBy;
  let cont = ownIn > 0;
  const msgs: string[] = [];
  const returnCoin = (pred: (c: Coin) => boolean) => {
    const target = coins.find((c) => c.pocketed && pred(c));
    if (!target) return false;
    const spot = freeSpot(coins);
    coins = coins.map((c) => (c.id === target.id ? { ...c, pocketed: false, ...spot } : c));
    return true;
  };

  scores[t] += ownIn;
  scores[1 - t] += oppIn;
  if (ownIn) msgs.push(`${names[t]} pocketed ${ownIn}`);
  if (oppIn) msgs.push(`${oppIn} for ${names[1 - t]}`);

  if (queenIn) {
    if (strikerPocketed) {
      returnCoin((c) => c.kind === "q");
      queen = "board";
      queenBy = null;
    } else if (ownIn > 0) {
      queen = "covered";
      queenBy = t;
      scores[t] += 3;
      msgs.push("Queen covered! +3");
    } else {
      queen = "pending";
      queenBy = t;
      cont = true;
      msgs.push("Queen pocketed. Cover it with your next shot");
    }
  } else if (s.queen === "pending" && s.queenBy === t) {
    if (ownIn > 0 && !strikerPocketed) {
      queen = "covered";
      scores[t] += 3;
      msgs.push("Queen covered! +3");
    } else {
      returnCoin((c) => c.kind === "q");
      queen = "board";
      queenBy = null;
      msgs.push("Queen not covered: back to the centre");
    }
  }

  if (strikerPocketed) {
    fouls[t] += 1;
    cont = false;
    if (scores[t] > 0 && returnCoin((c) => c.kind === own)) scores[t] -= 1;
    msgs.unshift(`Foul! Striker pocketed${scores[t] >= 0 ? " (−1, a coin returns)" : ""}`);
  }

  const left = (k: CoinKind) => coins.filter((c) => !c.pocketed && c.kind === k).length;
  const over = left("w") === 0 || left("b") === 0;
  let winner: number | null = null;
  if (over) {
    if (scores[0] !== scores[1]) winner = scores[0] > scores[1] ? 0 : 1;
    else winner = left("w") === 0 ? 0 : 1;
  }
  const turn = (over ? t : cont ? t : 1 - t) as 0 | 1;
  if (!over) msgs.push(cont ? `${names[t]} shoots again` : `${names[turn]} to shoot`);
  else msgs.push(`${names[winner!]} wins the board`);

  return { ...s, coins, scores, fouls, queen, queenBy, turn, shots: s.shots + 1, over, winner, msg: msgs.join(" · ") };
}

/** An illegal shot (backward, or striker off the baseline): foul, penalty and the turn passes. */
function illegalShot(s: CarromState, reason: string, names: string[]): CarromState {
  const t = s.turn;
  const own = OWN[t];
  let coins = s.coins;
  const scores: [number, number] = [...s.scores];
  const fouls: [number, number] = [...s.fouls];
  fouls[t] += 1;
  const returnCoin = (pred: (c: Coin) => boolean) => {
    const target = coins.find((c) => c.pocketed && pred(c));
    if (!target) return false;
    const spot = freeSpot(coins);
    coins = coins.map((c) => (c.id === target.id ? { ...c, pocketed: false, ...spot } : c));
    return true;
  };
  let penalty = "";
  if (scores[t] > 0 && returnCoin((c) => c.kind === own)) {
    scores[t] -= 1;
    penalty = " (−1, a coin returns)";
  }
  let queen = s.queen;
  let queenBy = s.queenBy;
  if (s.queen === "pending" && s.queenBy === t) {
    returnCoin((c) => c.kind === "q");
    queen = "board";
    queenBy = null;
  }
  const turn = (1 - t) as 0 | 1;
  return { ...s, coins, scores, fouls, queen, queenBy, turn, shots: s.shots + 1, msg: `Foul! ${reason}${penalty} · ${names[turn]} to shoot` };
}

export default function CarromGame() {
  const shell = useShell();
  const { config, net, paused, ended } = shell;
  const isAi = config.mode === "ai";
  const mySeat = net ? net.mySeat : isAi ? 0 : null;

  const names = useMemo(() => {
    if (net) return [net.seats[0]?.name ?? "White", net.seats[1]?.name ?? "Black"];
    if (isAi) return [shell.playerName, `Computer L${config.aiLevel}`];
    return ["White", "Black"];
  }, [net, isAi, shell.playerName, config.aiLevel]);

  const simRef = useRef<CarromSim | null>(null);
  const anim = useRef<{ pocketed: number[]; strikerPocketed: boolean; calm: number; remote: CarromState | null } | null>(null);
  const [animating, setAnimating] = useState(false);
  const [strikerX, setStrikerX] = useState(SIZE / 2);
  const [aim, setAim] = useState<{ angle: number; power: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const [flash, setFlash] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  });

  const [state, commit, myTurn, stateRef] = useSyncedState<CarromState>(() => (shell.resumeState as CarromState) ?? initial(), {
    net,
    turnOf: (s) => (s.over ? -1 : s.turn),
    validate: (prev, next) =>
      next.shots === prev.shots + 1 &&
      (!next.lastShot || next.lastShot.id === prev.lastShot?.id || (isForwardShot(prev.turn, next.lastShot.angle) && onBaseline(next.lastShot.x))) &&
      next.coins.length === prev.coins.length &&
      next.scores.every((v, i) => Math.abs(v - prev.scores[i]) <= 12) &&
      next.coins.every((c) => c.x >= 0 && c.x <= SIZE && c.y >= 0 && c.y <= SIZE),
    onRemote: (prev, next) => {
      // replay the opponent's shot locally for the animation, then snap to their settled state
      const sim = simRef.current;
      if (!sim) return;
      if (!next.lastShot || next.lastShot.id === prev.lastShot?.id) {
        // no new shot: an illegal-shot foul, just flash and snap to the new state
        if (next.fouls.some((f, i) => f !== prev.fouls[i])) {
          shell.sound("foul");
          setFlash((f) => f + 1);
        }
        return;
      }
      sim.setCoins(prev.coins);
      anim.current = { pocketed: [], strikerPocketed: false, calm: 0, remote: next };
      sim.shoot(next.lastShot.x, BASE_Y[prev.turn], next.lastShot.angle, next.lastShot.power);
      setAnimating(true);
    },
  });

  // physics world
  useEffect(() => {
    const sim = new CarromSim();
    sim.onHit = (i) => shell.sound("hit", i);
    sim.setCoins(stateRef.current.coins);
    simRef.current = sim;
    return () => {
      simRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep the world in sync with committed state while idle
  useEffect(() => {
    if (!anim.current) simRef.current?.setCoins(state.coins);
  }, [state.coins]);

  const strikerY = BASE_Y[state.turn];
  const strikerOk = state.coins.every((c) => c.pocketed || Math.hypot(c.x - strikerX, c.y - strikerY) > COIN_R + STRIKER_R + 1);
  const isAiTurn = isAi && state.turn === 1;
  const canAct = !paused && !ended && !animating && !state.over && myTurn && !isAiTurn;

  const foul = (reason: string) => {
    shell.sound("foul");
    setFlash((f) => f + 1);
    setAim(null);
    setStrikerX(SIZE / 2);
    commit((s) => illegalShot(s, reason, names));
  };

  const shoot = (x: number, angle: number, power: number) => {
    const sim = simRef.current;
    if (!sim) return;
    const seat = stateRef.current.turn;
    if (!onBaseline(x)) return foul("Striker must start on your baseline");
    if (!isForwardShot(seat, angle)) return foul("Backward shot: the striker must travel away from your baseline");
    anim.current = { pocketed: [], strikerPocketed: false, calm: 0, remote: null };
    sim.shoot(x, BASE_Y[stateRef.current.turn], angle, power);
    stateRef.current = { ...stateRef.current, lastShot: { id: (stateRef.current.lastShot?.id ?? 0) + 1, x, angle, power } };
    setAnimating(true);
    setAim(null);
    shell.sound("hit", power);
  };

  // render + physics loop
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const sim = simRef.current;
      const a = anim.current;
      if (sim && a && !pausedRef.current) {
        const ev = sim.step();
        if (ev.pocketed.length) {
          a.pocketed.push(...ev.pocketed);
          shell.sound("pocket");
        }
        if (ev.strikerPocketed) {
          a.strikerPocketed = true;
          if (!a.remote) shell.sound("foul");
        }
        a.calm = sim.settled() ? a.calm + 1 : 0;
        if (a.calm > 10) {
          anim.current = null;
          sim.removeStriker();
          if (a.remote) {
            sim.setCoins(a.remote.coins);
            if (a.remote.fouls.some((f, i) => f !== stateRef.current.fouls[i])) setFlash((f) => f + 1);
          } else {
            const s = stateRef.current;
            const next = { ...resolveShot(s, a.pocketed, a.strikerPocketed, sim.positions(), names), lastShot: s.lastShot };
            if (a.strikerPocketed) setFlash((f) => f + 1);
            commit(next);
          }
          setAnimating(false);
        }
      }
      draw();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

  function draw() {
    const cv = canvasRef.current;
    const sim = simRef.current;
    if (!cv || !sim) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    if (cv.width !== Math.round(w * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(w * dpr);
    }
    const ctx = cv.getContext("2d")!;
    const k = cv.width / VIEW;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    // frame
    ctx.fillStyle = "#0A0A0A";
    ctx.fillRect(0, 0, VIEW, VIEW);
    ctx.fillStyle = "#262626";
    ctx.fillRect(4, 4, VIEW - 8, VIEW - 8);
    ctx.translate(M, M);
    // surface
    ctx.fillStyle = "#141414";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = "#F5F5F5";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, SIZE - 2, SIZE - 2);
    // baselines (all four sides, classic layout)
    const drawBase = (horizontal: boolean, pos: number) => {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#F5F5F5";
      for (const off of [-12, 12]) {
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(BASE_X[0], pos + off);
          ctx.lineTo(BASE_X[1], pos + off);
        } else {
          ctx.moveTo(pos + off, BASE_X[0]);
          ctx.lineTo(pos + off, BASE_X[1]);
        }
        ctx.stroke();
      }
      for (const end of BASE_X) {
        ctx.beginPath();
        if (horizontal) ctx.arc(end, pos, 12, 0, Math.PI * 2);
        else ctx.arc(pos, end, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    drawBase(true, BASE_Y[0]);
    drawBase(true, BASE_Y[1]);
    drawBase(false, BASE_Y[1]);
    drawBase(false, BASE_Y[0]);
    // diagonal arrows
    ctx.strokeStyle = "#737373";
    ctx.lineWidth = 1.2;
    for (const [px, py] of POCKETS) {
      const dx = Math.sign(SIZE / 2 - px);
      const dy = Math.sign(SIZE / 2 - py);
      ctx.beginPath();
      ctx.moveTo(px + dx * 50, py + dy * 50);
      ctx.lineTo(px + dx * 150, py + dy * 150);
      ctx.stroke();
    }
    // centre circles
    ctx.strokeStyle = "#F5F5F5";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, 82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, 16, 0, Math.PI * 2);
    ctx.stroke();
    // pockets
    for (const [px, py] of POCKETS) {
      ctx.fillStyle = "#0A0A0A";
      ctx.beginPath();
      ctx.arc(px, py, POCKET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#262626";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // coins
    const kinds = new Map(stateRef.current.coins.map((c) => [c.id, c.kind]));
    for (const [id, b] of sim.coins) {
      const kind = kinds.get(id);
      const { x, y } = b.position;
      ctx.beginPath();
      ctx.arc(x, y, COIN_R, 0, Math.PI * 2);
      ctx.fillStyle = kind === "w" ? "#F5F5F5" : kind === "b" ? "#262626" : "#E5A93C";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = kind === "w" ? "#D4D4D4" : kind === "b" ? "#737373" : "#0A0A0A";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, COIN_R * 0.55, 0, Math.PI * 2);
      ctx.strokeStyle = kind === "w" ? "#A3A3A3" : kind === "b" ? "#0A0A0A" : "#0A0A0A";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // striker
    const s = stateRef.current;
    const live = sim.strikerLive;
    const sx = live ? sim.striker.position.x : strikerX;
    const sy = live ? sim.striker.position.y : BASE_Y[s.turn];
    if (live || (!s.over && !anim.current)) {
      // aim guide
      if (!live && aim) {
        const len = 60 + aim.power * 260;
        const legal = isForwardShot(s.turn, aim.angle);
        ctx.setLineDash([8, 8]);
        ctx.strokeStyle = legal ? "rgba(229,169,60,0.55)" : "rgba(239,68,68,0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(aim.angle) * 700, sy + Math.sin(aim.angle) * 700);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = legal ? "#E5A93C" : "#EF4444";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(aim.angle) * len, sy + Math.sin(aim.angle) * len);
        ctx.stroke();
        ctx.lineCap = "butt";
      }
      ctx.beginPath();
      ctx.arc(sx, sy, STRIKER_R, 0, Math.PI * 2);
      ctx.fillStyle = "#D4D4D4";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = !live && !strikerOkRef.current ? "#EF4444" : "#E5A93C";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, STRIKER_R * 0.45, 0, Math.PI * 2);
      ctx.strokeStyle = "#0A0A0A";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  const strikerOkRef = useRef(strikerOk);
  useEffect(() => {
    strikerOkRef.current = strikerOk;
  });

  // reset striker to the centre of the baseline when the turn changes
  const [prevTurn, setPrevTurn] = useState(state.turn);
  if (prevTurn !== state.turn) {
    setPrevTurn(state.turn);
    setStrikerX(SIZE / 2);
  }

  // computer shot
  useEffect(() => {
    if (!isAiTurn || paused || ended || animating || state.over) return;
    const shot = chooseShot(state.coins, 1, OWN[1], config.aiLevel, state.queen === "board");
    let x = strikerX;
    const steps = 18;
    let i = 0;
    const id = setInterval(() => {
      i++;
      x = strikerX + ((shot.x - strikerX) * i) / steps;
      setStrikerX(x);
      if (i >= steps) {
        clearInterval(id);
        setAim({ angle: shot.angle, power: shot.power });
      }
    }, 25);
    const t = setTimeout(() => shoot(shot.x, shot.angle, shot.power), 1300);
    return () => {
      clearInterval(id);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAiTurn, paused, ended, animating, state.shots, state.turn]);

  // autosave + finish
  useEffect(() => {
    if (ended) return;
    shell.autosave(state);
    if (state.over && state.winner !== null) shell.finish(resultFor(state.winner));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function resultFor(winner: number | null, reason?: "resign" | "end"): MatchResult {
    const outcome: MatchResult["outcome"] = reason === "resign" ? "resigned" : winner === null ? "abandoned" : mySeat === null ? "completed" : winner === mySeat ? "win" : "loss";
    return {
      outcome,
      winner: winner !== null ? names[winner] : null,
      moves: state.shots,
      score: `${state.scores[0]}–${state.scores[1]}`,
      details: { scores: state.scores, fouls: state.fouls, queen: state.queen, queenBy: state.queenBy !== null ? names[state.queenBy] : null, mode: config.mode, players: names },
    };
  }
  useEffect(() => {
    shell.setSummary((reason) => {
      if (reason === "resign") return { ...resultFor(1, "resign"), winner: names[1] };
      const lead = state.scores[0] === state.scores[1] ? null : state.scores[0] > state.scores[1] ? 0 : 1;
      return { ...resultFor(null, "end"), winner: lead !== null ? names[lead] : null };
    });
  });

  // pointer aiming (slingshot: drag away from the shot direction)
  const toBoard = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * VIEW - M, y: ((e.clientY - r.top) / r.height) * VIEW - M };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!canAct) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    dragStart.current = toBoard(e);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragStart.current || !canAct) return;
    const p = toBoard(e);
    const dx = dragStart.current.x - p.x;
    const dy = dragStart.current.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) return setAim(null);
    setAim({ angle: Math.atan2(dy, dx), power: Math.min(1, dist / 200) });
  };
  const onUp = () => {
    const a = aim;
    dragStart.current = null;
    if (!canAct || !a) return setAim(null);
    if (!strikerOk) {
      shell.sound("foul");
      setFlash((f) => f + 1);
      setAim(null);
      return;
    }
    if (a.power < 0.06) return setAim(null);
    shoot(strikerX, a.angle, a.power);
  };

  const left = (k: CoinKind) => state.coins.filter((c) => !c.pocketed && c.kind === k).length;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {[0, 1].map((p) => (
          <div key={p} className={cx("tt-card flex items-center gap-2 px-3 py-2", state.turn === p && !state.over && "border-accent")}>
            <span className={cx("h-5 w-5 shrink-0 rounded-full border-2", p === 0 ? "border-board-light-2 bg-board-light" : "border-dim bg-board-dark-2")} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{names[p]}</p>
              <p className="text-[10px] text-dim">
                {left(OWN[p])} left · {state.fouls[p]} foul{state.fouls[p] === 1 ? "" : "s"}
                {state.queen === "covered" && state.queenBy === p ? " · ♛" : ""}
              </p>
            </div>
            <span className="font-mono text-xl font-black tabular-nums">{state.scores[p]}</span>
          </div>
        ))}
      </div>

      <div className="relative">
        <canvas
          ref={canvasRef}
          className={cx("block aspect-square w-full touch-none select-none rounded-xl", canAct && "cursor-crosshair")}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => ((dragStart.current = null), setAim(null))}
        />
        {flash > 0 && <div key={flash} className="tt-flash pointer-events-none absolute inset-0 rounded-xl bg-alert" />}
      </div>

      <div className="tt-card space-y-2 p-3">
        <div className="flex items-center gap-3">
          <span className="w-14 text-xs text-dim">Striker</span>
          <input
            type="range"
            min={BASE_X[0]}
            max={BASE_X[1]}
            step={1}
            value={strikerX}
            disabled={!canAct}
            onChange={(e) => setStrikerX(Number(e.target.value))}
            className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-line accent-[#E5A93C] disabled:opacity-40"
            aria-label="Striker position on baseline"
          />
        </div>
        <p className={cx("text-xs", (!strikerOk || (aim && !isForwardShot(state.turn, aim.angle))) && canAct ? "text-alert" : "text-muted")}>
          {canAct && aim && !isForwardShot(state.turn, aim.angle)
            ? "Backward aim! Releasing now is a foul. Drag the other way to shoot forward."
            : !strikerOk && canAct
            ? "Striker overlaps a coin. Slide it to a clear spot."
            : animating
              ? "…"
              : isAiTurn
                ? `${names[1]} is lining up a shot…`
                : net && !myTurn
                  ? `Waiting for ${names[state.turn]}…`
                  : canAct
                    ? `${names[state.turn]}: slide the striker, then drag back on the board and release to shoot.`
                    : state.msg}
        </p>
        <p className="truncate text-[11px] text-dim">{state.msg}</p>
      </div>
    </div>
  );
}
