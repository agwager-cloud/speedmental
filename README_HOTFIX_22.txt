SPEED MENTAL — HOTFIX 22
Countdown duration display + Participation Award spin

WHAT CHANGED
1. The Game scene timer now displays the host-selected round duration during the countdown.
   Example: a 30-second game displays TIME 0:30 before the round begins instead of TIME 1:00.

2. Added an automatic Participation Award spin on Final Results.
   - Eligible pool: connected human players who finished in the final Top 10.
   - Bots are never eligible.
   - The server selects the winner so all devices see the same result.
   - The previous participation-award winner is excluded from the next draw when more than one eligible human exists.
   - If only one human is eligible, that player can still win.

3. Added a synchronized award presentation.
   - Animated finalist-name spin.
   - Short winner celebration with confetti.
   - Play Again / Return to Lobby remain protected by the celebration overlay while the draw runs.

4. Added a persistent ★ AWARD badge beside the winner.
   - Top 10 final leaderboard.
   - Podium card when the winner is in the Top 3.
   - Full Class Round Breakdown / View All 40 screen.

FILES CHANGED
- client/src/scenes/GameScene.ts
- client/src/scenes/FinalResultsScene.ts
- client/src/types.ts
- server/src/index.ts
- server/src/types.ts

DEPLOYMENT
- Client and server changed.
- Push the source hotfix to GitHub so Render redeploys the server.
- After Render is live, upload the itch.io ZIP as the replacement HTML5 build.
