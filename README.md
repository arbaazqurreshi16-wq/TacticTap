# TacticTap (`tactical-tap`)

A mobile-first, zero-ad board-game hub built with **Next.js 16 (App Router) + TypeScript + Tailwind CSS v4**.
Five games, each playable against a 5-level computer opponent, as local pass & play, or online with a room code.

| Game | Route | Players | Notes |
| --- | --- | --- | --- |
| Chess | `/games/chess` | 2 | `chess.js` rules, SVG board, minimax/alpha-beta AI in a Web Worker, PGN saved |
| Ludo | `/games/ludo` | 2–4 | 6-to-exit, safe squares, captures, exact home entry, extra turns |
| Property Grid | `/games/property-tycoon` | 2–4 | Original 24-space city board, districts, upgrades, Holding, bankruptcy |
| Cipher Grid | `/games/cipher-grid` | 2 teams | Original 354-word bank with category tags, spymaster key, turn timer |
| Carrom | `/games/carrom` | 2 | Matter.js physics, drag-to-aim striker, queen cover, striker fouls |

Other routes: `/` hub, `/multiplayer` rooms, `/history` saved matches, `/login` email/password or guest.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

No configuration is needed: without Supabase env vars the app runs in **local guest mode**
(history and saves in `localStorage`, multiplayer rooms between tabs of the same browser).

## Supabase (accounts, synced history, cross-device multiplayer)

1. Create a Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor (tables `matches` and `saved_games` with row-level security).
3. In Authentication, enable **Email** and **Allow anonymous sign-ins** (used by “Continue as guest”).
4. Copy `.env.example` to `.env.local` and fill in:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

Multiplayer uses Supabase Realtime **Broadcast + Presence** channels named `tt-room-<CODE>`; no table is needed.

## Architecture

```
src/
  app/                 routes (all game pages are static shells around client components)
  components/
    GameShell.tsx      shared match lifecycle used by every game
  games/
    registry.tsx       game id → component, rules, setup options (code-split with next/dynamic)
    chess|ludo|carrom|property|cipher/
      engine.ts / ai.ts  pure rules + computer players (testable without React)
      *Game.tsx          UI, reads match state via useShell()
      rules.tsx          rules drawer content
  lib/
    auth.tsx           Supabase auth + local guest fallback
    history.ts         match results + in-progress autosave (Supabase or localStorage, offline queue)
    sound.ts           Web Audio synthesized effects, global mute
    multiplayer/
      transport.ts     Supabase Realtime room, or BroadcastChannel fallback
      net.ts           useSyncedState: sequenced, validated state sync
```

### GameShell

Every game is wrapped in `GameShell`, which provides:

- **Start Game** dialog: Single Player vs Computer (Level 1–5) or Local Pass & Play, player count, per-game options
- **Pause / Resume** overlay that freezes timers, AI turns, physics and board input
- **Resign / End Game** confirmation modal
- **Mute** toggle (Web Audio synthesized sounds, no audio files)
- **Rules** drawer
- **Auto-save** of in-progress state (offers “Resume” next visit) and of final results to Supabase, or `localStorage` when signed out/offline

Games call `useShell()` for `config`, `paused`, `finish(result)`, `autosave(state)` and `setSummary()`.

### Multiplayer

The host creates a room (6-character code, no ambiguous characters), everyone else joins by code or invite link.
The lobby shows connected players, ready status and host controls (game choice, Start, Pause, End Game, Rematch).
During a match each move is broadcast as a full state with a sequence number. Every receiving device checks the
sequence, that the sender owns the seat whose turn it is, and a game-specific validator (for example chess replays the
move with `chess.js`) before applying it; invalid updates trigger a resync from the host.
Each device saves the finished match to its own player’s history.

## Design system

Tokens live in `src/app/globals.css` and are exposed to Tailwind as `bg-bg`, `bg-surface`, `border-line`,
`text-accent`, `text-valid`, `text-alert`, `bg-board-light`, etc.

| Token | Value | Use |
| --- | --- | --- |
| bg | `#0A0A0A` | hub shell |
| surface / line | `#141414` / `#262626` | cards and 1px borders |
| board | `#0A0A0A` `#1F1F1F` vs `#F5F5F5` `#D4D4D4` | boards and pieces |
| accent | `#E5A93C` | active turn, primary buttons, aim guides |
| valid | `#2EC4B6` | legal moves, selection rings, wins |
| alert | `#EF4444` | fouls, illegal moves, end/resign |

## PWA and Android

`app/manifest.ts` and `public/sw.js` make the app installable and playable offline after the first visit.
To ship an Android `.aab`, wrap the app with Capacitor (`npx cap add android`), either pointing `server.url` at the
Vercel deployment or bundling a static export as `webDir`.

## Scripts

```bash
npm run dev     # development server
npm run build   # production build
npm run lint    # eslint
```
