"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface Seat {
  clientId: string;
  name: string;
}

export interface StateMessage {
  matchId: string;
  seq: number;
  from: number; // seat index
  state: unknown;
  resync?: boolean;
}

/** What an online game sees: its seat, the other seats and a channel for validated state updates. */
export interface NetLink {
  roomCode: string;
  matchId: string;
  mySeat: number;
  hostSeat: number;
  seats: Seat[];
  sendState(msg: Omit<StateMessage, "matchId">): void;
  onState(cb: (msg: StateMessage) => void): () => void;
  requestSync(): void;
  onSyncRequest(cb: () => void): () => void;
  /** transient events (e.g. a Carrom shot to animate) */
  sendEvent(type: string, data: unknown): void;
  onEvent(cb: (type: string, data: unknown, fromSeat: number) => void): () => void;
  notify(text: string): void;
}

export interface SyncOptions<S> {
  net: NetLink | null;
  /** seat expected to act in this state; -1 = nobody (game over) */
  turnOf: (s: S) => number;
  /** game-specific legality check for a remote transition */
  validate?: (prev: S, next: S, fromSeat: number) => boolean;
  /** called after a remote state is accepted */
  onRemote?: (prev: S, next: S, fromSeat: number) => void;
}

/**
 * Game state that is shared across an online room. Locally it is plain React state.
 * Online, each committed state is broadcast with a sequence number. Receivers accept it only if
 * the sequence is next, the sender is the seat whose turn it was, and the game validator passes.
 */
export function useSyncedState<S>(initial: S | (() => S), opts: SyncOptions<S>) {
  const [state, setState] = useState<S>(initial);
  const stateRef = useRef(state);
  const seqRef = useRef(0);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });
  const { net } = opts;

  const commit = useCallback(
    (next: S | ((prev: S) => S)) => {
      const prev = stateRef.current;
      const value = typeof next === "function" ? (next as (p: S) => S)(prev) : next;
      if (value === prev) return;
      stateRef.current = value;
      setState(value);
      const n = optsRef.current.net;
      if (n) {
        seqRef.current += 1;
        n.sendState({ seq: seqRef.current, from: n.mySeat, state: value });
      }
    },
    [],
  );

  useEffect(() => {
    if (!net) return;
    const offState = net.onState((msg) => {
      const o = optsRef.current;
      const prev = stateRef.current;
      const next = msg.state as S;
      if (msg.resync) {
        if (msg.from !== net.hostSeat || msg.seq < seqRef.current) return;
      } else {
        if (msg.seq <= seqRef.current) return;
        if (msg.seq > seqRef.current + 1) {
          net.requestSync();
          return;
        }
        const expected = o.turnOf(prev);
        if (expected !== msg.from || (o.validate && !o.validate(prev, next, msg.from))) {
          net.notify(`Rejected an invalid update from ${net.seats[msg.from]?.name ?? "a player"}. Resyncing…`);
          net.requestSync();
          return;
        }
      }
      seqRef.current = msg.seq;
      stateRef.current = next;
      setState(next);
      o.onRemote?.(prev, next, msg.from);
    });
    const offSync = net.onSyncRequest(() => {
      if (net.mySeat === net.hostSeat) net.sendState({ seq: seqRef.current, from: net.mySeat, state: stateRef.current, resync: true });
    });
    return () => {
      offState();
      offSync();
    };
  }, [net]);

  const myTurn = !net || opts.turnOf(state) === net.mySeat;
  return [state, commit, myTurn, stateRef] as const;
}
