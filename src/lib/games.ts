import type { GameId } from "./types";

export interface GameMeta {
  id: GameId;
  name: string;
  tagline: string;
  href: string;
  minPlayers: number;
  maxPlayers: number;
  /** player counts offered in the setup dialog */
  playerOptions: number[];
}

export const GAMES: GameMeta[] = [
  { id: "chess", name: "Chess", tagline: "Classic strategy, 5 AI levels", href: "/games/chess", minPlayers: 2, maxPlayers: 2, playerOptions: [2] },
  { id: "ludo", name: "Ludo", tagline: "Race four tokens home", href: "/games/ludo", minPlayers: 2, maxPlayers: 4, playerOptions: [2, 3, 4] },
  { id: "property-tycoon", name: "Property Grid", tagline: "Buy districts, build, bankrupt rivals", href: "/games/property-tycoon", minPlayers: 2, maxPlayers: 4, playerOptions: [2, 3, 4] },
  { id: "cipher-grid", name: "Cipher Grid", tagline: "One-word clues, 25 hidden words", href: "/games/cipher-grid", minPlayers: 2, maxPlayers: 4, playerOptions: [2] },
  { id: "carrom", name: "Carrom", tagline: "Flick, pocket, cover the queen", href: "/games/carrom", minPlayers: 2, maxPlayers: 2, playerOptions: [2] },
];

export const gameMeta = (id: GameId) => GAMES.find((g) => g.id === id)!;
