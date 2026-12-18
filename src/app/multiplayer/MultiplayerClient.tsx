"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import GameShell, { type OnlineBinding } from "@/components/GameShell";
import { GameIcon } from "@/components/GameIcons";
import { REGISTRY } from "@/games/registry";
import { useAuth } from "@/lib/auth";
import { GAMES, gameMeta } from "@/lib/games";
import type { NetLink, Seat, StateMessage } from "@/lib/multiplayer/net";
import { createTransport, isValidCode, makeRoomCode, normalizeCode, type RoomMember, type RoomTransport, type WireMessage } from "@/lib/multiplayer/transport";
import { supabaseEnabled } from "@/lib/supabase";
import type { GameId } from "@/lib/types";
import { cx, randomSeed, uid } from "@/lib/util";

interface MatchInfo {
  matchId: string;
  game: GameId;
  seed: number;
  seats: Seat[];
}

/** Room state owned by the host and mirrored by everyone else. */
interface RoomState {
  game: GameId;
  match: MatchInfo | null;
  paused: boolean;
  endSignal: number;
  rev: number;
}

const CLIENT_KEY = "tt-client-id";
function clientId() {
  let id = sessionStorage.getItem(CLIENT_KEY);
  if (!id) {
    id = uid();
    sessionStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

export default function MultiplayerClient() {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [createGame, setCreateGame] = useState<GameId>("chess");
  const [isCreator, setIsCreator] = useState(false);

  useEffect(() => {
    // deep link: /multiplayer?room=ABC123
    const q = normalizeCode(new URLSearchParams(window.location.search).get("room") ?? "");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read URL once on mount
    if (isValidCode(q)) setJoinCode(q);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- default the display name from the session
    if (user && !name) setName(user.name);
  }, [user, name]);

  if (code) return <Room code={code} name={name.trim() || "Player"} creator={isCreator} initialGame={createGame} onLeave={() => (setCode(null), setIsCreator(false))} />;

  return (
    <div className="mx-auto min-h-dvh max-w-lg px-4 pb-10 pt-5">
      <header className="mb-5 flex items-center gap-3">
        <Link href="/" className="tt-btn px-3" aria-label="Back">
          ←
        </Link>
        <div>
          <h1 className="text-xl font-black">Multiplayer</h1>
          <p className="text-xs text-dim">Play together with a 6-character room code</p>
        </div>
      </header>

      {!supabaseEnabled && (
        <p className="mb-4 rounded-xl border border-accent/40 bg-accent/5 p-3 text-xs text-muted">
          <b className="text-accent">Local mode.</b> Supabase isn&apos;t configured, so rooms only connect tabs of this browser. Add Supabase env vars to play across devices.
        </p>
      )}

      <div className="tt-card mb-4 p-4">
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-dim">Your name</label>
        <input className="tt-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Display name" />
      </div>

      <div className="tt-card mb-4 space-y-3 p-4">
        <p className="font-bold">Create a room</p>
        <div className="grid grid-cols-5 gap-1.5">
          {GAMES.map((g) => (
            <button
              key={g.id}
              onClick={() => setCreateGame(g.id)}
              className={cx("flex flex-col items-center gap-1 rounded-xl border p-2 text-[10px] font-semibold", createGame === g.id ? "border-accent text-accent" : "border-line text-muted")}
            >
              <GameIcon id={g.id} className="h-7 w-7" />
              <span className="truncate">{g.name.split(" ")[0]}</span>
            </button>
          ))}
        </div>
        <button
          className="tt-btn-primary w-full"
          disabled={!name.trim()}
          onClick={() => {
            setIsCreator(true);
            setCode(makeRoomCode());
          }}
        >
          Create {gameMeta(createGame).name} room
        </button>
      </div>

      <div className="tt-card space-y-3 p-4">
        <p className="font-bold">Join a room</p>
        <div className="flex gap-2">
          <input
            className="tt-input text-center font-mono text-lg uppercase tracking-[0.4em]"
            value={joinCode}
            onChange={(e) => setJoinCode(normalizeCode(e.target.value))}
            placeholder="ABC123"
            inputMode="text"
            autoCapitalize="characters"
          />
          <button className="tt-btn-primary" disabled={!isValidCode(joinCode) || !name.trim()} onClick={() => setCode(joinCode)}>
            Join
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Room({ code, name, creator, initialGame, onLeave }: { code: string; name: string; creator: boolean; initialGame: GameId; onLeave: () => void }) {
  const { user } = useAuth();
  const [me] = useState(() => clientId());
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [room, setRoom] = useState<RoomState>({ game: initialGame, match: null, paused: false, endSignal: 0, rev: 0 });
  const [status, setStatus] = useState<"connecting" | "ok" | "error">("connecting");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [noHost, setNoHost] = useState(false);
  const transport = useRef<RoomTransport | null>(null);
  const listeners = useRef(new Set<(m: WireMessage) => void>());
  const roomRef = useRef(room);
  useEffect(() => {
    roomRef.current = room;
  });

  const myMember = members.find((m) => m.id === me);
  const isHost = Boolean(myMember?.isHost);
  const host = members.find((m) => m.isHost);

  const isHostRef = useRef(isHost);
  useEffect(() => {
    isHostRef.current = isHost;
  });

  const notify = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 3500);
  }, []);

  // connect
  useEffect(() => {
    const tr = createTransport(code);
    transport.current = tr;
    const offMembers = tr.onMembers(setMembers);
    const offMsg = tr.onMessage((msg) => {
      if (msg.type === "room") {
        const incoming = msg.data as RoomState;
        if (incoming.rev >= roomRef.current.rev) setRoom(incoming);
      } else if (msg.type === "room-req") {
        // someone asked for the room state; the host answers
        if (tr && roomRef.current && isHostRef.current) tr.send("room", roomRef.current);
      }
      listeners.current.forEach((l) => l(msg));
    });
    tr.join({ id: me, userId: user?.id ?? null, name, ready: false, isHost: creator, joinedAt: Date.now() })
      .then(() => {
        setStatus("ok");
        if (!creator) tr.send("room-req", null);
      })
      .catch((e: Error) => {
        setStatus("error");
        setError(e.message);
      });
    return () => {
      offMembers();
      offMsg();
      tr.leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // host: broadcast room whenever it or the member list changes
  const publish = useCallback((next: RoomState) => {
    const withRev = { ...next, rev: roomRef.current.rev + 1 };
    roomRef.current = withRev;
    setRoom(withRev);
    transport.current?.send("room", withRev);
  }, []);
  useEffect(() => {
    if (isHost) transport.current?.send("room", roomRef.current);
  }, [isHost, members.length]);

  // host migration: if no host is present, the earliest member takes over
  useEffect(() => {
    if (status !== "ok" || !members.length) return;
    if (host) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- derived from presence
      setNoHost(false);
      return;
    }
    const t = setTimeout(() => {
      if (members[0]?.id === me && roomRef.current.rev > 0) {
        transport.current?.updateMe({ isHost: true });
        notify("The host left. You are now the host.");
      } else setNoHost(true);
    }, 4000);
    return () => clearTimeout(t);
  }, [members, host, me, status, notify]);

  const meta = gameMeta(room.game);
  const players = members.slice(0, meta.maxPlayers);
  const spectators = members.slice(meta.maxPlayers);
  const allReady = players.length >= meta.minPlayers && players.every((m) => m.ready || m.isHost);
  const match = room.match;
  const mySeat = match ? match.seats.findIndex((s) => s.clientId === me) : -1;

  const startMatch = () => {
    publish({ ...roomRef.current, paused: false, match: { matchId: uid(), game: roomRef.current.game, seed: randomSeed(), seats: players.map((m) => ({ clientId: m.id, name: m.name })) } });
  };

  const [net, setNet] = useState<NetLink | null>(null);
  const matchId = match?.matchId;
  useEffect(() => {
    setNet(match && mySeat >= 0 ? buildNet(match, mySeat, code, transport, listeners, notify) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, mySeat]);

  const leave = () => {
    transport.current?.leave();
    onLeave();
  };

  /* ---------- in a match ---------- */
  if (match && net && net.matchId === match.matchId) {
    const entry = REGISTRY[match.game];
    const { Game } = entry;
    const binding: OnlineBinding = {
      net,
      config: { mode: "online", aiLevel: 4, players: match.seats.length, seed: match.seed },
      isHost,
      paused: room.paused,
      endSignal: room.endSignal,
      setPaused: (p) => publish({ ...roomRef.current, paused: p }),
      endMatch: () => publish({ ...roomRef.current, paused: false, endSignal: roomRef.current.endSignal + 1 }),
      rematch: () => publish({ ...roomRef.current, paused: false, match: { ...match, matchId: uid(), seed: randomSeed() } }),
      leave,
    };
    return (
      <>
        <GameShell key={match.matchId} game={match.game} rules={entry.rules} online={binding}>
          <Game />
        </GameShell>
        {toast && <Toast text={toast} />}
        {members.length < match.seats.length && (
          <div className="fixed inset-x-0 top-2 z-50 mx-auto w-fit rounded-full border border-alert/60 bg-bg px-3 py-1 text-xs text-alert">A player disconnected. Waiting for them to rejoin…</div>
        )}
      </>
    );
  }

  /* ---------- lobby ---------- */
  return (
    <div className="mx-auto min-h-dvh max-w-lg px-4 pb-10 pt-5">
      <header className="mb-5 flex items-center gap-3">
        <button className="tt-btn px-3" onClick={leave} aria-label="Leave room">
          ←
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-black">Room lobby</h1>
          <p className="text-xs text-dim">{status === "connecting" ? "Connecting…" : status === "error" ? "Connection failed" : `${members.length} connected`}</p>
        </div>
      </header>

      {error && <p className="mb-4 rounded-xl border border-alert/50 bg-alert/10 p-3 text-sm text-alert">{error}</p>}
      {match && mySeat < 0 && <p className="mb-4 rounded-xl border border-line p-3 text-sm text-muted">A match is in progress. You&apos;ll be seated for the next one.</p>}
      {noHost && !host && <p className="mb-4 rounded-xl border border-alert/50 bg-alert/10 p-3 text-sm text-alert">No host found for this code yet. Check the code, or wait for the host to open the room.</p>}

      <div className="tt-card mb-4 p-5 text-center">
        <p className="text-xs uppercase tracking-widest text-dim">Room code</p>
        <p className="mt-1 font-mono text-4xl font-black tracking-[0.35em] text-accent">{code}</p>
        <div className="mt-3 flex justify-center gap-2">
          <button
            className="tt-btn px-3 py-1.5 text-xs"
            onClick={() => {
              void navigator.clipboard?.writeText(code);
              notify("Code copied");
            }}
          >
            Copy code
          </button>
          <button
            className="tt-btn px-3 py-1.5 text-xs"
            onClick={() => {
              const url = `${window.location.origin}/multiplayer?room=${code}`;
              if (navigator.share) void navigator.share({ title: "Join my TacticTap room", url });
              else {
                void navigator.clipboard?.writeText(url);
                notify("Invite link copied");
              }
            }}
          >
            Share link
          </button>
        </div>
      </div>

      <div className="tt-card mb-4 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Game {isHost ? "(host picks)" : ""}</p>
        <div className="grid grid-cols-5 gap-1.5">
          {GAMES.map((g) => (
            <button
              key={g.id}
              disabled={!isHost}
              onClick={() => publish({ ...roomRef.current, game: g.id })}
              className={cx("flex flex-col items-center gap-1 rounded-xl border p-2 text-[10px] font-semibold disabled:cursor-default", room.game === g.id ? "border-accent text-accent" : "border-line text-dim")}
            >
              <GameIcon id={g.id} className="h-7 w-7" />
              <span className="truncate">{g.name.split(" ")[0]}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          {meta.name}: {meta.minPlayers === meta.maxPlayers ? `${meta.minPlayers} players` : `${meta.minPlayers}–${meta.maxPlayers} players`}
          {room.game === "cipher-grid" && " · seats 1–2 are spymasters; 3–4 guessers (missing guessers are played by the computer)"}
        </p>
      </div>

      <div className="tt-card mb-4 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Players</p>
        <ul className="space-y-1.5">
          {players.map((m, i) => (
            <li key={m.id} className="flex items-center gap-2 rounded-xl border border-line bg-bg px-3 py-2">
              <span className="w-5 font-mono text-xs text-dim">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {m.name} {m.id === me && <span className="text-dim">(you)</span>}
              </span>
              {m.isHost && <span className="tt-chip border-accent/60 text-accent">host</span>}
              <span className={cx("tt-chip", m.ready || m.isHost ? "border-valid/60 text-valid" : "")}>{m.ready || m.isHost ? "ready" : "not ready"}</span>
            </li>
          ))}
          {Array.from({ length: Math.max(0, meta.minPlayers - players.length) }, (_, i) => (
            <li key={`empty-${i}`} className="rounded-xl border border-dashed border-line px-3 py-2 text-sm text-dim">
              Waiting for a player…
            </li>
          ))}
        </ul>
        {spectators.length > 0 && <p className="mt-2 text-xs text-dim">Watching: {spectators.map((s) => s.name).join(", ")} (room is full for {meta.name})</p>}
      </div>

      {isHost ? (
        <button className="tt-btn-primary w-full py-3 text-base" disabled={!allReady || status !== "ok"} onClick={startMatch}>
          {allReady ? `Start ${meta.name}` : players.length < meta.minPlayers ? `Need ${meta.minPlayers - players.length} more player${meta.minPlayers - players.length === 1 ? "" : "s"}` : "Waiting for everyone to be ready"}
        </button>
      ) : (
        <button
          className={cx("w-full py-3 text-base", myMember?.ready ? "tt-btn" : "tt-btn-primary")}
          disabled={status !== "ok"}
          onClick={() => transport.current?.updateMe({ ready: !myMember?.ready })}
        >
          {myMember?.ready ? "Not ready" : "I'm ready"}
        </button>
      )}

      <p className="mt-4 text-center text-[11px] text-dim">
        Moves are validated on every device before they&apos;re applied. Finished matches are saved to each player&apos;s history.
      </p>
      {toast && <Toast text={toast} />}
    </div>
  );
}

function buildNet(
match: MatchInfo,
mySeat: number,
code: string,
transport: React.RefObject<RoomTransport | null>,
listeners: React.RefObject<Set<(m: WireMessage) => void>>,
notify: (t: string) => void,
): NetLink {
  const tr = { send: (type: string, data: unknown) => transport.current?.send(type, data) };
  const seatOfClient = (cid: string) => match.seats.findIndex((s) => s.clientId === cid);
  const sub = (type: string, cb: (data: unknown, msg: WireMessage) => void) => {
    const l = (m: WireMessage) => m.type === type && cb(m.data, m);
    listeners.current.add(l);
    return () => void listeners.current.delete(l);
  };
  return {
    roomCode: code,
    matchId: match.matchId,
    mySeat,
    hostSeat: 0,
    seats: match.seats,
    sendState: (m) => tr.send("state", { ...m, matchId: match.matchId } satisfies StateMessage),
    onState: (cb) =>
      sub("state", (data, wire) => {
        const m = data as StateMessage;
        // drop stale matches and spoofed seats
        if (m.matchId !== match.matchId || seatOfClient(wire.from) !== m.from) return;
        cb(m);
      }),
    requestSync: () => tr.send("sync-req", { matchId: match.matchId }),
    onSyncRequest: (cb) => sub("sync-req", (d) => (d as { matchId: string }).matchId === match.matchId && cb()),
    sendEvent: (type, data) => tr.send("event", { matchId: match.matchId, type, data }),
    onEvent: (cb) =>
      sub("event", (d, wire) => {
        const e = d as { matchId: string; type: string; data: unknown };
        if (e.matchId === match.matchId) cb(e.type, e.data, seatOfClient(wire.from));
      }),
    notify,
  };
}

function Toast({ text }: { text: string }) {
  return <div className="tt-pop fixed inset-x-0 bottom-5 z-[60] mx-auto w-fit max-w-[90vw] rounded-xl border border-line bg-surface px-4 py-2 text-sm shadow-lg">{text}</div>;
}
