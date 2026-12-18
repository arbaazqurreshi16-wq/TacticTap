import type { MatchConfig } from "@/lib/types";
import { cx } from "@/lib/util";

export const cipherRules = (
  <>
    <p>Two teams, <b className="text-accent">Amber</b> and <b className="text-valid">Teal</b>, race to find their secret words among 25 cards. Only each team&apos;s spymaster sees the key.</p>
    <h3>Cards</h3>
    <ul>
      <li>Amber has 9 words (they go first), Teal has 8, 7 are neutral and 1 is the <b className="text-alert">hazard</b>.</li>
    </ul>
    <h3>A turn</h3>
    <ul>
      <li>The spymaster gives <b>one word</b> and a <b>number</b>: how many cards relate to that word. The clue can&apos;t be or contain a word on the board.</li>
      <li>Guessers tap cards one at a time, up to the number plus one.</li>
      <li>Your team&apos;s colour: keep guessing. Neutral or the other team&apos;s colour: turn ends. The hazard: your team loses immediately.</li>
      <li>Each phase has a 90-second countdown. When it runs out the turn passes.</li>
    </ul>
    <h3>Pass &amp; Play</h3>
    <p>The device prompts you to hand it to the spymaster before the key can be shown, and to the guessers before guessing. The key toggle stays off by default.</p>
    <h3>Single player</h3>
    <p>Pick your role: <b>Guesser</b> (a computer spymaster clues you) or <b>Spymaster</b> (a computer teammate guesses your clues). The Teal team is fully computer-controlled.</p>
    <h3>Computer levels</h3>
    <ul>
      <li><b>1</b> random single-word links and guesses</li>
      <li><b>2</b> strongest category for one word, up to 2</li>
      <li><b>3</b> best own-versus-opponent category link</li>
      <li><b>4</b> also avoids any category touching the hazard</li>
      <li><b>5</b> highest weighted multi-word link avoiding the hazard and opponent words, plus smart bonus guesses</li>
    </ul>
    <p className="mt-3">Computer clues are category words such as ANIMAL, KITCHEN or TRAVEL.</p>
  </>
);

export function cipherSetup(cfg: MatchConfig, set: (p: Partial<MatchConfig>) => void) {
  if (cfg.mode !== "ai") return null;
  const v = cfg.variant === "spymaster" ? "spymaster" : "guesser";
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-dim">Your role (Amber team)</p>
      <div className="grid grid-cols-2 gap-2">
        {[
          ["guesser", "Guesser", "Computer gives you clues"],
          ["spymaster", "Spymaster", "Computer guesses your clues"],
        ].map(([k, label, sub]) => (
          <button key={k} onClick={() => set({ variant: k })} className={cx("rounded-xl border p-2.5 text-left", v === k ? "border-valid bg-valid/10" : "border-line bg-bg")}>
            <p className="text-sm font-bold">{label}</p>
            <p className="text-[11px] text-muted">{sub}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
