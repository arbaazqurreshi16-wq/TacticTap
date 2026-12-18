export const carromRules = (
  <>
    <p>Flick the striker to knock your coins into the four corner pockets. White plays from the bottom baseline and owns the white coins; Black plays from the top and owns the dark coins.</p>
    <h3>Shooting</h3>
    <ul>
      <li>Use the <b>Striker</b> slider to place the striker on your baseline. A red rim means it overlaps a coin.</li>
      <li>Drag anywhere on the board, pulling <b>away</b> from where you want to shoot. The amber line shows direction and power. Release to shoot.</li>
    </ul>
    <h3>Scoring</h3>
    <ul>
      <li>Each of your coins pocketed: <b>+1</b>, and you shoot again.</li>
      <li>Pocketing an opponent&apos;s coin scores for them and ends your turn.</li>
      <li><b>Queen</b> (amber): pocket it, then <b>cover</b> it by pocketing one of your coins in the same or very next shot for <b>+3</b>. Fail to cover and the queen returns to the centre.</li>
    </ul>
    <h3>Fouls</h3>
    <ul>
      <li>Pocketing the striker is a foul: your turn ends, you lose a point and one of your pocketed coins returns to the centre.</li>
      <li>
        The striker must start on your baseline and travel <b>forward</b>, away from your own edge. A backward or sideways shot is a foul with the same penalty. The aim line turns red before you release an illegal shot.
      </li>
    </ul>
    <h3>Winning</h3>
    <p>The board ends when every coin of one colour is pocketed. Higher score wins; on a tie, the player who cleared their colour wins.</p>
    <h3>Computer levels</h3>
    <ul>
      <li><b>1</b> random angle and power</li>
      <li><b>2</b> aims straight at the nearest coin</li>
      <li><b>3</b> lines a coin up with a pocket, with some jitter</li>
      <li><b>4</b> tight alignment and distance-scaled power</li>
      <li><b>5</b> scores every coin, pocket and striker position and takes the best shot</li>
    </ul>
  </>
);
