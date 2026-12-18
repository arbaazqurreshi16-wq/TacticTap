import type { AiLevel } from "@/lib/types";
import { chooseMove } from "./ai";

self.onmessage = (e: MessageEvent<{ id: number; fen: string; level: AiLevel }>) => {
  const { id, fen, level } = e.data;
  const m = chooseMove(fen, level);
  (self as unknown as Worker).postMessage({ id, move: m ? { from: m.from, to: m.to, promotion: m.promotion } : null });
};
