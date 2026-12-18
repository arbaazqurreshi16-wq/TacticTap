export const ludoRules = (
  <>
    <p>Race all four of your tokens around the board and into the centre before anyone else.</p>
    <h3>Turn</h3>
    <ul>
      <li>Tap the die to roll, then tap a highlighted (teal ring) token to move it.</li>
      <li>A token leaves its base only on a <b>6</b>, onto your start square.</li>
      <li>Rolling a 6, capturing, or bringing a token home earns an <b>extra roll</b>.</li>
      <li>
        <b>Three 6s in a row</b> forfeits the turn: every move made during that streak is undone and play passes on.
      </li>
      <li>If no token can move, the turn passes automatically.</li>
    </ul>
    <h3>Capturing &amp; safety</h3>
    <ul>
      <li>Land exactly on an opponent&apos;s token to send it back to base.</li>
      <li>Grey squares with a star, and every start square, are <b>safe</b>: no captures there.</li>
    </ul>
    <h3>Home</h3>
    <ul>
      <li>After a full lap, tokens turn into your home column. You need the <b>exact</b> roll to reach the centre.</li>
      <li>First player with all four tokens home wins.</li>
    </ul>
    <h3>Players</h3>
    <p>Circle, Square, Triangle and Diamond tokens. 2-player games use opposite corners.</p>
    <h3>Computer levels</h3>
    <ul>
      <li><b>1</b> random movable token</li>
      <li><b>2</b> prefers releasing tokens from base</li>
      <li><b>3</b> captures first</li>
      <li><b>4</b> captures, then moves threatened tokens to safe squares</li>
      <li><b>5</b> weighs captures, safety, blocking and finishing together</li>
    </ul>
  </>
);
