"use client";

import type { AiLevel } from "@/lib/types";
import { chooseMove } from "./ai";

type Mv = { from: string; to: string; promotion?: string } | null;

let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (m: Mv) => void>();

function getWorker() {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./ai.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ id: number; move: Mv }>) => {
      waiting.get(e.data.id)?.(e.data.move);
      waiting.delete(e.data.id);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Runs the search off the main thread so the board stays responsive. Falls back to inline search. */
export function requestAiMove(fen: string, level: AiLevel): Promise<Mv> {
  const w = getWorker();
  if (!w) {
    const m = chooseMove(fen, level);
    return Promise.resolve(m ? { from: m.from, to: m.to, promotion: m.promotion } : null);
  }
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ id, fen, level });
  });
}
