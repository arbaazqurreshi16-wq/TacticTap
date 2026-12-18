"use client";

import GameShell from "@/components/GameShell";
import type { GameId } from "@/lib/types";
import { REGISTRY } from "./registry";

export function GamePage({ game }: { game: GameId }) {
  const entry = REGISTRY[game];
  const { Game } = entry;
  return (
    <GameShell game={game} rules={entry.rules} setupExtras={entry.setupExtras}>
      <Game />
    </GameShell>
  );
}
