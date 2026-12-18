import type { MatchConfig } from "@/lib/types";
import { cx } from "@/lib/util";

export const chessRules = (
  <>
    <p>Checkmate the opposing king. Standard FIDE movement, castling, en passant and promotion all apply.</p>
    <h3>Playing</h3>
    <ul>
      <li>Tap a piece to see its legal moves (teal dots, teal rings for captures), then tap a target square.</li>
      <li>The amber squares show the last move. A red square means that king is in check.</li>
      <li>Each side&apos;s clock counts the time it has spent thinking. Clocks freeze while paused.</li>
    </ul>
    <h3>Draws</h3>
    <ul>
      <li>Stalemate, threefold repetition, insufficient material and the 50-move rule end the game as a draw.</li>
    </ul>
    <h3>Computer levels</h3>
    <ul>
      <li><b>1</b> random legal move</li>
      <li><b>2</b> grabs the biggest capture available</li>
      <li><b>3</b> picks the move with the best material balance</li>
      <li><b>4</b> looks two plies ahead (minimax)</li>
      <li><b>5</b> looks three plies ahead with alpha-beta pruning</li>
    </ul>
    <p className="mt-3">Every finished game is saved with its full PGN.</p>
  </>
);

export function chessSetup(cfg: MatchConfig, set: (p: Partial<MatchConfig>) => void) {
  if (cfg.mode !== "ai") return null;
  const v = cfg.variant ?? "w";
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Play as</p>
      <div className="flex gap-2">
        {[
          ["w", "White"],
          ["b", "Black"],
          ["random", "Random"],
        ].map(([k, label]) => (
          <button key={k} onClick={() => set({ variant: k })} className={cx("flex-1 rounded-xl border py-2 text-sm font-semibold", v === k ? "border-valid text-valid" : "border-line bg-bg")}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
