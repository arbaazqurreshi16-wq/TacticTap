import Link from "next/link";
import { GameIcon } from "@/components/GameIcons";
import { UserBadge } from "@/components/UserBadge";
import { GAMES } from "@/lib/games";

export default function Home() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 pb-10 pt-5">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 512 512" className="h-8 w-8" aria-hidden>
            <rect width="512" height="512" rx="96" fill="#141414" />
            <g transform="translate(96 96)">
              <rect width="160" height="160" fill="#F5F5F5" />
              <rect x="160" y="160" width="160" height="160" fill="#F5F5F5" />
            </g>
            <circle cx="256" cy="256" r="58" fill="#E5A93C" />
          </svg>
          <div>
            <p className="text-lg font-black leading-none tracking-tight">TacticTap</p>
            <p className="text-[11px] text-dim">No ads. Instant play.</p>
          </div>
        </div>
        <UserBadge />
      </header>

      <section className="mb-4 grid grid-cols-2 gap-3">
        <Link href="/multiplayer" className="tt-card group flex flex-col gap-1 p-4 transition hover:border-valid">
          <span className="text-xs font-semibold uppercase tracking-wider text-valid">Online</span>
          <span className="font-bold">Multiplayer</span>
          <span className="text-xs text-muted">Create or join a room with a 6-character code</span>
        </Link>
        <Link href="/history" className="tt-card group flex flex-col gap-1 p-4 transition hover:border-accent">
          <span className="text-xs font-semibold uppercase tracking-wider text-accent">Records</span>
          <span className="font-bold">Match History</span>
          <span className="text-xs text-muted">Results, durations and moves for every game</span>
        </Link>
      </section>

      <h2 className="mb-3 mt-2 text-xs font-semibold uppercase tracking-wider text-dim">Games</h2>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAMES.map((g) => (
          <Link key={g.id} href={g.href} className="tt-card group flex items-center gap-4 p-4 transition hover:border-accent active:scale-[0.99]">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-line bg-bg text-board-light transition group-hover:text-accent">
              <GameIcon id={g.id} className="h-11 w-11" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{g.name}</p>
              <p className="text-xs text-muted">{g.tagline}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <span className="tt-chip">AI 1–5</span>
                <span className="tt-chip">Pass &amp; Play</span>
                <span className="tt-chip">{g.minPlayers === g.maxPlayers ? `${g.minPlayers}P` : `${g.minPlayers}–${g.maxPlayers}P`}</span>
              </div>
            </div>
            <span className="text-dim transition group-hover:translate-x-0.5 group-hover:text-accent">→</span>
          </Link>
        ))}
      </section>

      <footer className="mt-auto pt-10 text-center text-[11px] text-dim">Works offline once loaded · Install from your browser menu</footer>
    </div>
  );
}
