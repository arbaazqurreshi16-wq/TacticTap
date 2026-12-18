export type GameId = "chess" | "ludo" | "property-tycoon" | "cipher-grid" | "carrom";
export type PlayMode = "ai" | "local" | "online";
export type AiLevel = 1 | 2 | 3 | 4 | 5;

export interface MatchConfig {
  mode: PlayMode;
  aiLevel: AiLevel;
  /** number of seats in the match (players or teams) */
  players: number;
  /** deterministic seed shared by all clients in an online match */
  seed: number;
  /** game specific option, e.g. Cipher Grid role */
  variant?: string;
}

export type MatchOutcome = "win" | "loss" | "draw" | "resigned" | "completed" | "abandoned";

export interface MatchResult {
  outcome: MatchOutcome;
  winner?: string | null;
  score?: string | null;
  moves?: number | null;
  details?: Record<string, unknown>;
}

export interface MatchRecord {
  id: string;
  user_id: string | null;
  game: GameId;
  mode: PlayMode;
  ai_level: number | null;
  outcome: MatchOutcome;
  winner: string | null;
  duration_sec: number;
  moves: number | null;
  score: string | null;
  details: Record<string, unknown> | null;
  room_code: string | null;
  created_at: string;
}

export interface SavedGame {
  game: GameId;
  config: MatchConfig;
  state: unknown;
  elapsedMs: number;
  updatedAt: string;
}
