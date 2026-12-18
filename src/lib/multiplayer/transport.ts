"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "../supabase";

export interface RoomMember {
  id: string; // client id (stable per tab)
  userId: string | null;
  name: string;
  ready: boolean;
  isHost: boolean;
  joinedAt: number;
}

export interface WireMessage {
  type: string;
  from: string; // client id
  data: unknown;
}

/** Minimal room transport. Supabase Realtime when configured, BroadcastChannel (same browser, other tabs) otherwise. */
export interface RoomTransport {
  readonly kind: "supabase" | "local";
  join(me: RoomMember): Promise<void>;
  updateMe(patch: Partial<RoomMember>): void;
  onMembers(cb: (members: RoomMember[]) => void): () => void;
  send(type: string, data: unknown): void;
  onMessage(cb: (msg: WireMessage) => void): () => void;
  leave(): void;
}

const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I confusion
export function makeRoomCode() {
  let s = "";
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  for (const n of buf) s += ROOM_CHARS[n % ROOM_CHARS.length];
  return s;
}
export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const isValidCode = (c: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(c);

const sortMembers = (m: RoomMember[]) => m.slice().sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));

class SupabaseTransport implements RoomTransport {
  readonly kind = "supabase" as const;
  private channel: RealtimeChannel | null = null;
  private me: RoomMember | null = null;
  private memberCbs = new Set<(m: RoomMember[]) => void>();
  private msgCbs = new Set<(m: WireMessage) => void>();

  constructor(private code: string) {}

  join(me: RoomMember) {
    this.me = me;
    const sb = getSupabase()!;
    const ch = sb.channel(`tt-room-${this.code}`, { config: { broadcast: { self: false, ack: false }, presence: { key: me.id } } });
    this.channel = ch;
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<RoomMember>();
      const members: RoomMember[] = [];
      for (const key of Object.keys(state)) {
        const metas = state[key];
        if (metas?.length) {
          const { ...m } = metas[metas.length - 1] as RoomMember & { presence_ref?: string };
          delete (m as { presence_ref?: string }).presence_ref;
          members.push(m);
        }
      }
      const sorted = sortMembers(members);
      this.memberCbs.forEach((cb) => cb(sorted));
    });
    ch.on("broadcast", { event: "msg" }, ({ payload }) => {
      this.msgCbs.forEach((cb) => cb(payload as WireMessage));
    });
    return new Promise<void>((resolve, reject) => {
      ch.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await ch.track(me);
          resolve();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          reject(new Error(`Realtime connection failed (${status})`));
        }
      });
    });
  }

  updateMe(patch: Partial<RoomMember>) {
    if (!this.me || !this.channel) return;
    this.me = { ...this.me, ...patch };
    void this.channel.track(this.me);
  }

  onMembers(cb: (m: RoomMember[]) => void) {
    this.memberCbs.add(cb);
    return () => void this.memberCbs.delete(cb);
  }

  send(type: string, data: unknown) {
    if (!this.channel || !this.me) return;
    void this.channel.send({ type: "broadcast", event: "msg", payload: { type, from: this.me.id, data } satisfies WireMessage });
  }

  onMessage(cb: (m: WireMessage) => void) {
    this.msgCbs.add(cb);
    return () => void this.msgCbs.delete(cb);
  }

  leave() {
    if (this.channel) {
      void this.channel.untrack();
      void getSupabase()?.removeChannel(this.channel);
    }
    this.channel = null;
  }
}

/** Offline fallback: rooms shared between tabs of the same browser via BroadcastChannel, presence via heartbeats. */
class LocalTransport implements RoomTransport {
  readonly kind = "local" as const;
  private bc: BroadcastChannel | null = null;
  private me: RoomMember | null = null;
  private seen = new Map<string, { m: RoomMember; at: number }>();
  private memberCbs = new Set<(m: RoomMember[]) => void>();
  private msgCbs = new Set<(m: WireMessage) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private code: string) {}

  private emitMembers() {
    const list = sortMembers([...this.seen.values()].map((v) => v.m));
    this.memberCbs.forEach((cb) => cb(list));
  }

  async join(me: RoomMember) {
    this.me = me;
    this.seen.set(me.id, { m: me, at: Date.now() });
    const bc = new BroadcastChannel(`tt-room-${this.code}`);
    this.bc = bc;
    bc.onmessage = (ev) => {
      const msg = ev.data as { kind: string; member?: RoomMember; id?: string; wire?: WireMessage };
      if (msg.kind === "hello" || msg.kind === "beat") {
        const isNew = !this.seen.has(msg.member!.id);
        this.seen.set(msg.member!.id, { m: msg.member!, at: Date.now() });
        if (msg.kind === "hello" || isNew) bc.postMessage({ kind: "beat", member: this.me });
        this.emitMembers();
      } else if (msg.kind === "bye") {
        this.seen.delete(msg.id!);
        this.emitMembers();
      } else if (msg.kind === "wire") {
        this.msgCbs.forEach((cb) => cb(msg.wire!));
      }
    };
    bc.postMessage({ kind: "hello", member: me });
    this.timer = setInterval(() => {
      bc.postMessage({ kind: "beat", member: this.me });
      const now = Date.now();
      let changed = false;
      for (const [id, v] of this.seen) if (id !== this.me!.id && now - v.at > 6000) {
          this.seen.delete(id);
          changed = true;
        }
      if (changed) this.emitMembers();
    }, 2000);
    this.emitMembers();
  }

  updateMe(patch: Partial<RoomMember>) {
    if (!this.me) return;
    this.me = { ...this.me, ...patch };
    this.seen.set(this.me.id, { m: this.me, at: Date.now() });
    this.bc?.postMessage({ kind: "beat", member: this.me });
    this.emitMembers();
  }

  onMembers(cb: (m: RoomMember[]) => void) {
    this.memberCbs.add(cb);
    return () => void this.memberCbs.delete(cb);
  }

  send(type: string, data: unknown) {
    this.bc?.postMessage({ kind: "wire", wire: { type, from: this.me!.id, data } satisfies WireMessage });
  }

  onMessage(cb: (m: WireMessage) => void) {
    this.msgCbs.add(cb);
    return () => void this.msgCbs.delete(cb);
  }

  leave() {
    if (this.timer) clearInterval(this.timer);
    this.bc?.postMessage({ kind: "bye", id: this.me?.id });
    this.bc?.close();
    this.bc = null;
  }
}

export function createTransport(code: string): RoomTransport {
  return getSupabase() ? new SupabaseTransport(code) : new LocalTransport(code);
}
