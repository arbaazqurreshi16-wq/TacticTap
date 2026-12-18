export const propertyRules = (
  <>
    <p>Buy up city districts, collect rent, build upgrades and be the last player standing, or the richest when the round limit hits.</p>
    <h3>Your turn</h3>
    <ul>
      <li>Roll two dice and move clockwise. Passing <b>Launch</b> pays you $200.</li>
      <li>Land on an unowned lot or rail line and choose to <b>buy</b> it or pass.</li>
      <li>Land on someone else&apos;s lot and you pay them rent.</li>
      <li><b>Signal</b> spaces draw an event card. <b>Fees</b> are paid to the bank.</li>
      <li>Doubles let you roll again. Three doubles in a row sends you to Holding.</li>
    </ul>
    <h3>Districts &amp; upgrades</h3>
    <ul>
      <li>Owning every lot in a district doubles its base rent.</li>
      <li>With a full district you can add up to 4 upgrade levels per lot, building evenly across the district.</li>
      <li>Rent multiplies sharply with each level (×4, ×10, ×22, ×34 base).</li>
    </ul>
    <h3>Trading</h3>
    <ul>
      <li>During your turn (after rolling), tap <b>Propose a trade</b>: pick a player, the lots each side gives, and cash in either direction.</li>
      <li>The other player can <b>accept</b>, <b>decline</b> or <b>counter</b> with their own terms. Up to 3 counter-offers per negotiation.</li>
      <li>Lots in a district with upgrades can&apos;t be traded until the upgrades are sold.</li>
    </ul>
    <h3>Holding</h3>
    <ul>
      <li>While held, roll for doubles to leave, pay $50, or use a Release Pass. After three failed rolls you pay $50 and move.</li>
    </ul>
    <h3>Running out of cash</h3>
    <ul>
      <li>If you can&apos;t pay, upgrades are sold back at half price, then lots at half price. If that still isn&apos;t enough you&apos;re bankrupt and out.</li>
      <li>The game ends when one player remains, or after 30 rounds by highest net worth.</li>
    </ul>
    <h3>Computer levels</h3>
    <ul>
      <li><b>1</b> buys or passes at random</li>
      <li><b>2</b> buys anything under $200</li>
      <li><b>3</b> buys while keeping a 30% cash buffer</li>
      <li><b>4</b> builds toward full districts and upgrades them</li>
      <li><b>5</b> return-on-investment buying, danger-aware reserves, best-value upgrades and buyout offers to complete districts</li>
    </ul>
    <p className="mt-2">Every computer player answers your trade offers. From level 3 up they counter with a cash ask when a deal is close, and higher levels demand a bigger premium for lots that complete a district.</p>
  </>
);
