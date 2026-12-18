"use client";

import { useEffect, useMemo, useState } from "react";
import { Modal, useShell } from "@/components/GameShell";
import { useSyncedState } from "@/lib/multiplayer/net";
import type { MatchResult } from "@/lib/types";
import { cx, rng } from "@/lib/util";
import { TokenShape } from "../ludo/tokens";
import {
  GROUPS,
  HOLD_FEE,
  MAX_LEVEL,
  ROUND_LIMIT,
  SPACES,
  MAX_COUNTERS,
  aiRespondTrade,
  counterTrade,
  describeTrade,
  proposeTrade,
  tradeProblem,
  tradeable,
  aiTradeOffer,
  aiUpgrades,
  aiWantsToBuy,
  buy,
  canUpgrade,
  endTurn,
  groupMembers,
  initialPG,
  leaveHold,
  netWorth,
  rentOf,
  rollDice,
  round,
  settleTrade,
  upgrade,
  type PGState,
  type Trade,
} from "./engine";

/** ring position → [row, col] on a 7×7 grid, starting bottom-right and running clockwise */
function cellPos(i: number): [number, number] {
  if (i <= 6) return [6, 6 - i];
  if (i <= 12) return [6 - (i - 6), 0];
  if (i <= 18) return [0, i - 12];
  return [i - 18, 6];
}

const TOKEN_COLORS = [0, 1, 2, 3];

export default function PropertyGame() {
  const shell = useShell();
  const { config, net, paused, ended } = shell;
  const isAi = config.mode === "ai";
  const mode = config.mode;
  const players = net ? net.seats.length : config.players;
  const mySeat = net ? net.mySeat : isAi ? 0 : null;

  const names = useMemo(
    () =>
      Array.from({ length: players }, (_, i) => {
        if (net) return net.seats[i]?.name ?? `Player ${i + 1}`;
        if (isAi) return i === 0 ? shell.playerName : `CPU ${i} (L${config.aiLevel})`;
        return `Player ${i + 1}`;
      }),
    [players, net, isAi, shell.playerName, config.aiLevel],
  );

  const [state, commit, myTurn] = useSyncedState<PGState>(() => (shell.resumeState as PGState) ?? initialPG(players, rng(config.seed || 1)), {
    net,
    // while an offer is open, the player who must answer it is the one allowed to act
    turnOf: (s) => (s.phase === "over" ? -1 : s.trade ? s.trade.to : s.turn),
    validate: (prev, next) => {
      if (next.players.length !== prev.players.length) return false;
      // a settled trade may move the traded lots between its two parties only
      if (prev.trade && !next.trade) {
        const t = prev.trade;
        for (let i = 0; i < SPACES.length; i++) {
          if (prev.owner[i] === next.owner[i]) continue;
          const ok = (t.give.includes(i) && next.owner[i] === t.to) || (t.take.includes(i) && next.owner[i] === t.from);
          if (!ok) return false;
        }
        return true;
      }
      // ownership may only move to the acting player or back to the bank
      for (let i = 0; i < SPACES.length; i++) {
        if (prev.owner[i] !== next.owner[i] && next.owner[i] !== null && next.owner[i] !== prev.turn) return false;
        if (next.level[i] > prev.level[i] && next.owner[i] !== prev.turn) return false;
      }
      return true;
    },
    onRemote: (prev, next) => {
      if (next.rollId !== prev.rollId) shell.sound("dice");
      else if (next.owner.some((o, i) => o !== prev.owner[i])) shell.sound("coin");
    },
  });

  const [detail, setDetail] = useState<number | null>(null);
  const [editor, setEditor] = useState<{ mode: "propose" | "counter"; draft: TradeDraft } | null>(null);
  const seat = state.turn;
  const me = state.players[seat];
  const isAiSeat = (i: number) => isAi && i !== 0;
  const humanTurn = !isAiSeat(seat);
  const canAct = !paused && !ended && state.phase !== "over" && myTurn && humanTurn && !state.trade;

  const act = (fn: (s: PGState) => PGState, sound?: Parameters<typeof shell.sound>[0]) => {
    commit(fn);
    if (sound) shell.sound(sound);
  };
  const roll = () => act((s) => rollDice(s, 1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6), names), "dice");

  // computer turns
  useEffect(() => {
    if (!isAiSeat(seat) || paused || ended || state.phase === "over" || state.trade) return;
    const lvl = config.aiLevel;
    const t = setTimeout(() => {
      if (state.phase === "roll") {
        if (me.inHold && (lvl >= 4 ? me.cash > 300 : lvl >= 2 && me.passes > 0)) act((s) => leaveHold(s, s.players[s.turn].passes > 0, names));
        else roll();
      } else if (state.phase === "buy") {
        const yes = aiWantsToBuy(state, lvl, Math.random);
        act((s) => buy(s, yes, names), yes ? "coin" : "tap");
      } else if (state.phase === "manage") {
        let s = state;
        if (lvl === 5 && !me.bankrupt) {
          const offer = aiTradeOffer(s);
          if (offer) {
            s = negotiateBetweenAis(proposeTrade(s, offer, names));
            if (s.trade) {
              // the offer now waits for a human answer
              commit(s);
              return;
            }
          }
        }
        if (!me.bankrupt) for (const i of aiUpgrades(s, lvl)) s = upgrade(s, i, names);
        commit(endTurn(s, names));
      }
    }, 750);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, paused, ended]);

  /** Let computer players answer each other until a human must respond or the deal closes. */
  function negotiateBetweenAis(s: PGState): PGState {
    for (let k = 0; k <= MAX_COUNTERS + 1 && s.trade && isAiSeat(s.trade.to); k++) {
      const reply = aiRespondTrade(s, s.trade, config.aiLevel);
      if (reply.kind === "counter") {
        const next = counterTrade(s, reply, names);
        s = next === s ? settleTrade(s, false, names) : next;
      } else s = settleTrade(s, reply.kind === "accept", names);
    }
    return s;
  }

  // a computer player answers an offer made to it
  useEffect(() => {
    if (!state.trade || !isAiSeat(state.trade.to) || paused || ended) return;
    const t = setTimeout(() => {
      const next = negotiateBetweenAis(state);
      commit(next);
      const closed = !next.trade;
      shell.sound(closed && next.log.at(-1)?.startsWith("Deal") ? "coin" : "tap");
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.trade, paused, ended]);

  const respondTrade = (accept: boolean) => act((s) => settleTrade(s, accept, names), accept ? "coin" : "tap");

  const otherPlayers = state.players.map((p, i) => (i !== seat && !p.bankrupt ? i : -1)).filter((i) => i >= 0);
  const openProposal = () => {
    setEditor({ mode: "propose", draft: { partner: otherPlayers[0], give: [], take: [], cash: 0 } });
  };
  const openCounter = (t: Trade) => {
    // the responder becomes the proposer: swap sides and flip the cash direction
    setEditor({ mode: "counter", draft: { partner: t.from, give: t.take.slice(), take: t.give.slice(), cash: -t.cash } });
  };
  const submitEditor = (d: TradeDraft) => {
    if (!editor) return;
    if (editor.mode === "propose") act((s) => proposeTrade(s, { from: s.turn, to: d.partner, give: d.give, take: d.take, cash: d.cash }, names), "tap");
    else act((s) => counterTrade(s, { give: d.give, take: d.take, cash: d.cash }, names), "tap");
    setEditor(null);
  };

  // autosave + finish
  useEffect(() => {
    if (ended) return;
    shell.autosave(state);
    if (state.phase === "over") shell.finish(resultFor(state.winner));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function resultFor(winner: number | null, reason?: "resign" | "end"): MatchResult {
    const outcome: MatchResult["outcome"] = reason === "resign" ? "resigned" : winner === null ? "abandoned" : mySeat === null ? "completed" : winner === mySeat ? "win" : "loss";
    const worth = state.players.map((_, i) => netWorth(state, i));
    return {
      outcome,
      winner: winner !== null ? names[winner] : null,
      moves: state.turns,
      score: worth.map((w, i) => `${names[i].split(" ")[0]} $${w}`).join(" · "),
      details: { netWorth: worth, rounds: round(state), bankrupt: state.players.map((p) => p.bankrupt) },
    };
  }
  useEffect(() => {
    shell.setSummary((reason) => {
      if (reason === "resign") return resultFor(null, "resign");
      const worth = state.players.map((p, i) => (p.bankrupt ? -1 : netWorth(state, i)));
      const lead = worth.indexOf(Math.max(...worth));
      return { ...resultFor(lead, "end"), outcome: mySeat === null ? "completed" : lead === mySeat ? "win" : "loss" };
    });
  });

  const upgradable = useMemo(() => SPACES.map((_, i) => i).filter((i) => canUpgrade(state, seat, i)), [state, seat]);
  const space = SPACES[me.pos];
  const tradeForHuman = state.trade && !isAiSeat(state.trade.to) && (!net || net.mySeat === state.trade.to);

  return (
    <div className="space-y-3">
      {/* board */}
      <div className="relative grid aspect-square w-full select-none grid-cols-7 grid-rows-7 gap-[2px] rounded-xl border border-line bg-line p-[2px]">
        {SPACES.map((sp, i) => {
          const [r, c] = cellPos(i);
          const owner = state.owner[i];
          const g = sp.group !== undefined ? GROUPS[sp.group] : null;
          const here = state.players.map((p, k) => (!p.bankrupt && p.pos === i ? k : -1)).filter((k) => k >= 0);
          const corner = [0, 6, 12, 18].includes(i);
          return (
            <button
              key={i}
              onClick={() => setDetail(i)}
              style={{ gridRow: r + 1, gridColumn: c + 1 }}
              className={cx("relative flex min-w-0 flex-col overflow-hidden rounded-[4px] bg-board-dark-2 text-left", i === me.pos && state.phase !== "over" && "ring-2 ring-accent ring-inset")}
            >
              {g && <span className="block h-[18%] w-full shrink-0" style={{ background: g.tone }} />}
              {sp.kind === "rail" && <span className="block h-[18%] w-full shrink-0 bg-[repeating-linear-gradient(90deg,#F5F5F5_0_3px,#0A0A0A_3px_6px)]" />}
              <span className={cx("px-0.5 pt-0.5 leading-[1.05] text-ink", corner ? "text-[8px] font-bold sm:text-[11px]" : "text-[7px] sm:text-[10px]")}>
                {corner ? sp.name.toUpperCase() : sp.name}
              </span>
              {sp.price && <span className="mt-auto px-0.5 text-[7px] text-dim sm:text-[9px]">${sp.price}</span>}
              {sp.kind === "fee" && <span className="mt-auto px-0.5 text-[7px] text-alert sm:text-[9px]">-${sp.fee}</span>}
              {sp.kind === "signal" && <span className="mx-auto mt-auto text-base text-accent sm:text-xl">✦</span>}
              {owner !== null && (
                <svg viewBox="0 0 20 20" className="absolute right-0.5 top-[20%] h-2.5 w-2.5 sm:h-3.5 sm:w-3.5">
                  <TokenShape color={TOKEN_COLORS[owner]} cx={10} cy={10} r={7} />
                </svg>
              )}
              {state.level[i] > 0 && (
                <span className="absolute left-0.5 top-[20%] flex gap-px">
                  {Array.from({ length: state.level[i] }, (_, k) => (
                    <span key={k} className="h-1 w-1 rounded-[1px] bg-valid sm:h-1.5 sm:w-1.5" />
                  ))}
                </span>
              )}
              {here.length > 0 && (
                <span className="absolute bottom-0.5 right-0.5 flex">
                  {here.map((k) => (
                    <svg key={k} viewBox="0 0 24 24" className="-ml-1 h-3.5 w-3.5 sm:h-5 sm:w-5">
                      <TokenShape color={TOKEN_COLORS[k]} cx={12} cy={12} r={8} />
                    </svg>
                  ))}
                </span>
              )}
            </button>
          );
        })}
        {/* centre */}
        <div className="col-span-5 col-start-2 row-span-5 row-start-2 flex flex-col items-center justify-center gap-2 rounded-md bg-bg p-2 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-dim">Property Grid · Round {Math.min(round(state), ROUND_LIMIT)}/{ROUND_LIMIT}</p>
          <div className="flex gap-2">
            {(state.dice ?? [0, 0]).map((d, k) => (
              <span key={k} className="flex h-9 w-9 items-center justify-center rounded-lg bg-board-light font-mono text-lg font-black text-bg sm:h-11 sm:w-11">
                {d || "·"}
              </span>
            ))}
          </div>
          {state.card && <p className="max-w-[90%] rounded-lg border border-accent/50 px-2 py-1 text-[10px] text-accent sm:text-xs">✦ {state.card}</p>}
          <div className="w-full space-y-0.5 overflow-hidden">
            {state.log.slice(-4).map((l, k, arr) => (
              <p key={k} className={cx("truncate text-[9px] sm:text-[11px]", k === arr.length - 1 ? "text-ink" : "text-dim")}>
                {l}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* players */}
      <div className="grid grid-cols-2 gap-2">
        {state.players.map((p, i) => (
          <div key={i} className={cx("tt-card flex items-center gap-2 px-2.5 py-2", i === seat && state.phase !== "over" && "border-accent", p.bankrupt && "opacity-40")}>
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
              <TokenShape color={TOKEN_COLORS[i]} cx={12} cy={12} r={9} />
            </svg>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">
                {names[i]}
                {p.inHold && <span className="ml-1 text-alert">· held</span>}
              </p>
              <p className="text-[10px] text-dim">
                {state.owner.filter((o) => o === i).length} props · worth ${netWorth(state, i)}
                {p.passes ? ` · ${p.passes} pass` : ""}
              </p>
            </div>
            <span className={cx("font-mono text-sm font-bold tabular-nums", p.bankrupt ? "text-alert" : "text-ink")}>{p.bankrupt ? "OUT" : `$${p.cash}`}</span>
          </div>
        ))}
      </div>

      {/* actions */}
      <div className="tt-card space-y-2 p-3">
        <p className="text-sm font-semibold text-accent">
          {state.phase === "over"
            ? `${state.winner !== null ? names[state.winner] : "Nobody"} wins!`
            : state.trade
              ? `${names[state.trade.to]} is considering ${names[state.trade.from]}'s offer…`
              : !humanTurn
                ? `${names[seat]} is thinking…`
                : net && !myTurn
                  ? `Waiting for ${names[seat]}…`
                  : `${names[seat]}${me.inHold ? " (in Holding)" : ""}: ${state.phase === "roll" ? "roll the dice" : state.phase === "buy" ? `buy ${space.name}?` : "manage or end your turn"}`}
        </p>
        {canAct && state.phase === "roll" && (
          <div className="flex flex-wrap gap-2">
            <button className="tt-btn-primary flex-1" onClick={roll}>
              {me.inHold ? "Roll for doubles" : "Roll dice"}
            </button>
            {me.inHold && (
              <button className="tt-btn" onClick={() => act((s) => leaveHold(s, s.players[s.turn].passes > 0, names), "coin")} disabled={me.cash < HOLD_FEE && !me.passes}>
                {me.passes ? "Use Release Pass" : `Pay $${HOLD_FEE}`}
              </button>
            )}
          </div>
        )}
        {canAct && state.phase === "buy" && (
          <div className="flex gap-2">
            <button className="tt-btn-primary flex-1" onClick={() => act((s) => buy(s, true, names), "coin")} disabled={me.cash < (space.price ?? 0)}>
              Buy for ${space.price}
            </button>
            <button className="tt-btn flex-1" onClick={() => act((s) => buy(s, false, names), "tap")}>
              Pass
            </button>
          </div>
        )}
        {canAct && state.phase === "manage" && (
          <>
            {upgradable.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {upgradable.map((i) => (
                  <button key={i} className="tt-btn px-2.5 py-1.5 text-xs" onClick={() => act((s) => upgrade(s, i, names), "coin")}>
                    ▲ {SPACES[i].name} (${GROUPS[SPACES[i].group!].upgrade})
                  </button>
                ))}
              </div>
            )}
            {otherPlayers.length > 0 && (
              <button className="tt-btn w-full" onClick={openProposal}>
                ⇄ Propose a trade
              </button>
            )}
            <button className="tt-btn-primary w-full" onClick={() => act((s) => endTurn(s, names), "tap")}>
              {state.dice && state.dice[0] === state.dice[1] && state.doubles > 0 && !me.inHold ? "Roll again (doubles)" : "End turn"}
            </button>
          </>
        )}
      </div>

      {/* trade offer waiting on a human on this device */}
      {tradeForHuman && state.trade && !editor && !paused && (
        <Modal>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            {state.trade.counters > 0 ? `Counter-offer ${state.trade.counters}/${MAX_COUNTERS}` : "Trade offer"}
            {mode === "local" ? ` · pass to ${names[state.trade.to]}` : ""}
          </p>
          <p className="mt-1 text-lg font-bold">
            {names[state.trade.from]} → {names[state.trade.to]}
          </p>
          <TradeSummary t={state.trade} names={names} />
          {tradeProblem(state, state.trade) && <p className="mt-2 text-xs text-alert">{tradeProblem(state, state.trade)}</p>}
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button className="tt-btn-danger" onClick={() => respondTrade(false)}>
              Decline
            </button>
            <button className="tt-btn" onClick={() => openCounter(state.trade!)} disabled={state.trade.counters >= MAX_COUNTERS}>
              Counter
            </button>
            <button className="tt-btn-primary" onClick={() => respondTrade(true)} disabled={Boolean(tradeProblem(state, state.trade))}>
              Accept
            </button>
          </div>
        </Modal>
      )}

      {/* trade builder: new proposal or counter-offer */}
      {editor && (
        <TradeEditor
          state={state}
          names={names}
          me={editor.mode === "propose" ? seat : state.trade!.to}
          partners={editor.mode === "propose" ? otherPlayers : [state.trade!.from]}
          initial={editor.draft}
          title={editor.mode === "propose" ? "Propose a trade" : `Counter ${names[state.trade!.from]}'s offer`}
          onCancel={() => setEditor(null)}
          onSubmit={submitEditor}
        />
      )}

      {/* space detail */}
      {detail !== null && (
        <Modal onClose={() => setDetail(null)}>
          <SpaceDetail state={state} i={detail} names={names} />
          <button className="tt-btn mt-4 w-full" onClick={() => setDetail(null)}>
            Close
          </button>
        </Modal>
      )}
    </div>
  );
}

function SpaceDetail({ state, i, names }: { state: PGState; i: number; names: string[] }) {
  const sp = SPACES[i];
  const owner = state.owner[i];
  const g = sp.group !== undefined ? GROUPS[sp.group] : null;
  return (
    <div>
      {g && <div className="mb-3 h-3 rounded" style={{ background: g.tone }} />}
      <p className="text-lg font-bold">{sp.name}</p>
      <p className="text-xs text-dim">
        {g ? `${g.name} district · ${groupMembers(sp.group!).length} lots` : sp.kind === "rail" ? "Rail line" : sp.kind === "signal" ? "Draw a Signal card" : sp.kind === "fee" ? "Pay the bank" : ""}
      </p>
      {sp.price && (
        <div className="mt-3 space-y-1 text-sm">
          <p>
            Price <b>${sp.price}</b> · Owner <b>{owner !== null ? names[owner] : "Bank"}</b>
          </p>
          {owner !== null && <p>Current rent: <b className="text-accent">${rentOf(state, i)}</b></p>}
          {g && (
            <p className="text-xs text-muted">
              Upgrade ${g.upgrade} each · Level {state.level[i]}/{MAX_LEVEL} · Rent by level: base ×2 with full district, then ×4, ×10, ×22, ×34
            </p>
          )}
          {sp.kind === "rail" && <p className="text-xs text-muted">Rent $25 with one line, $50 with both.</p>}
        </div>
      )}
    </div>
  );
}

export interface TradeDraft {
  partner: number;
  give: number[];
  take: number[];
  /** positive: you pay them; negative: they pay you */
  cash: number;
}

function Lots({ xs }: { xs: number[] }) {
  return <span className="flex flex-wrap gap-1">{xs.length ? xs.map((i) => <LotChip key={i} i={i} />) : <span className="text-dim">nothing</span>}</span>;
}

function TradeSummary({ t, names }: { t: Omit<Trade, "counters">; names: string[] }) {
  return (
    <div className="mt-3 space-y-2 text-sm">
      <div className="rounded-xl border border-line bg-bg p-2.5">
        <p className="mb-1 text-[11px] text-dim">{names[t.from]} gives</p>
        <Lots xs={t.give} />
        {t.cash > 0 && <p className="mt-1 font-mono text-accent">+ ${t.cash}</p>}
      </div>
      <div className="rounded-xl border border-line bg-bg p-2.5">
        <p className="mb-1 text-[11px] text-dim">{names[t.to]} gives</p>
        <Lots xs={t.take} />
        {t.cash < 0 && <p className="mt-1 font-mono text-accent">+ ${-t.cash}</p>}
      </div>
    </div>
  );
}

function LotChip({ i, active, onClick }: { i: number; active?: boolean; onClick?: () => void }) {
  const sp = SPACES[i];
  const g = sp.group !== undefined ? GROUPS[sp.group] : null;
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      onClick={onClick}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs",
        onClick ? (active ? "border-valid bg-valid/10 text-ink" : "border-line text-muted") : "border-line text-ink",
      )}
    >
      <span className="h-3 w-1.5 rounded-sm" style={{ background: g ? g.tone : "repeating-linear-gradient(0deg,#F5F5F5 0 2px,#0A0A0A 2px 4px)" }} />
      {sp.name} <span className="text-dim">${sp.price}</span>
    </Tag>
  );
}

function TradeEditor({
  state,
  names,
  me,
  partners,
  initial,
  title,
  onCancel,
  onSubmit,
}: {
  state: PGState;
  names: string[];
  me: number;
  partners: number[];
  initial: TradeDraft;
  title: string;
  onCancel: () => void;
  onSubmit: (d: TradeDraft) => void;
}) {
  const [d, setD] = useState<TradeDraft>(initial);
  const mine = tradeable(state, me);
  const theirs = tradeable(state, d.partner);
  const toggle = (key: "give" | "take", i: number) => setD((x) => ({ ...x, [key]: x[key].includes(i) ? x[key].filter((j) => j !== i) : [...x[key], i] }));
  const problem = tradeProblem(state, { from: me, to: d.partner, give: d.give, take: d.take, cash: d.cash });
  const pay = Math.abs(d.cash);
  const direction = d.cash >= 0 ? "you" : "them";
  return (
    <Modal onClose={onCancel}>
      <p className="text-lg font-bold">{title}</p>
      {partners.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {partners.map((p) => (
            <button
              key={p}
              onClick={() => setD({ partner: p, give: d.give, take: [], cash: d.cash })}
              className={cx("rounded-full border px-3 py-1 text-xs font-semibold", d.partner === p ? "border-accent bg-accent text-bg" : "border-line text-muted")}
            >
              {names[p]}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 max-h-[46vh] space-y-3 overflow-y-auto">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-dim">You give ({names[me]})</p>
          <div className="flex flex-wrap gap-1">
            {mine.length ? mine.map((i) => <LotChip key={i} i={i} active={d.give.includes(i)} onClick={() => toggle("give", i)} />) : <span className="text-xs text-dim">No tradeable lots</span>}
          </div>
        </div>
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-dim">You get ({names[d.partner]})</p>
          <div className="flex flex-wrap gap-1">
            {theirs.length ? theirs.map((i) => <LotChip key={i} i={i} active={d.take.includes(i)} onClick={() => toggle("take", i)} />) : <span className="text-xs text-dim">No tradeable lots</span>}
          </div>
        </div>
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-dim">Cash</p>
          <div className="flex items-center gap-2">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-bg p-1 text-xs">
              {(["you", "them"] as const).map((k) => (
                <button key={k} onClick={() => setD((x) => ({ ...x, cash: k === "you" ? Math.abs(x.cash) : -Math.abs(x.cash) }))} className={cx("rounded-lg px-2 py-1 font-semibold", direction === k ? "bg-surface-2 text-ink" : "text-dim")}>
                  {k === "you" ? "You pay" : "They pay"}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={0}
              step={10}
              inputMode="numeric"
              className="tt-input w-28 font-mono"
              value={pay}
              onChange={(e) => {
                const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                setD((x) => ({ ...x, cash: x.cash < 0 ? -v : v }));
              }}
              aria-label="Cash amount"
            />
          </div>
          <p className="mt-1 text-[11px] text-dim">
            You have ${state.players[me].cash} · {names[d.partner]} has ${state.players[d.partner].cash}
          </p>
        </div>
      </div>
      <p className={cx("mt-3 min-h-4 text-xs", problem ? "text-alert" : "text-muted")}>{problem ?? describeTrade({ from: me, to: d.partner, give: d.give, take: d.take, cash: d.cash }, names)}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="tt-btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="tt-btn-primary" disabled={Boolean(problem)} onClick={() => onSubmit(d)}>
          Send offer
        </button>
      </div>
    </Modal>
  );
}
