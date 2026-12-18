"use client";

import dynamic from "next/dynamic";
import type { ComponentType, ReactNode } from "react";
import type { GameId, MatchConfig } from "@/lib/types";
import { chessRules, chessSetup } from "./chess/rules";
import { ludoRules } from "./ludo/rules";
import { carromRules } from "./carrom/rules";
import { propertyRules } from "./property/rules";
import { cipherRules, cipherSetup } from "./cipher/rules";

export interface GameEntry {
  Game: ComponentType;
  rules: ReactNode;
  setupExtras?: (cfg: MatchConfig, set: (p: Partial<MatchConfig>) => void) => ReactNode;
}

const Loading = () => <div className="tt-card flex aspect-square w-full items-center justify-center text-sm text-dim">Loading board…</div>;

export const REGISTRY: Record<GameId, GameEntry> = {
  chess: { Game: dynamic(() => import("./chess/ChessGame"), { ssr: false, loading: Loading }), rules: chessRules, setupExtras: chessSetup },
  ludo: { Game: dynamic(() => import("./ludo/LudoGame"), { ssr: false, loading: Loading }), rules: ludoRules },
  carrom: { Game: dynamic(() => import("./carrom/CarromGame"), { ssr: false, loading: Loading }), rules: carromRules },
  "property-tycoon": { Game: dynamic(() => import("./property/PropertyGame"), { ssr: false, loading: Loading }), rules: propertyRules },
  "cipher-grid": { Game: dynamic(() => import("./cipher/CipherGame"), { ssr: false, loading: Loading }), rules: cipherRules, setupExtras: cipherSetup },
};
