SPEED MENTAL — HOTFIX 03
Room Codes, Mid-Game Joining, Negative Numbers and Final Results Layout

INSTALLATION
1. Stop the local game with Ctrl+C.
2. Extract this ZIP directly over:
   C:\Projects\speedmental
3. Allow Windows to replace the existing files.
4. Run:
   npm run dev

You do NOT need to run npm install again.

CHANGES
- Room code badges added to the Game, Round Results and Final Results scenes.
- Room codes remain visible without overlapping the top menu controls.
- Players may now join during a countdown, active round or round-results screen.
- Late joiners spectate the current round and automatically enter the next round.
- Spectators are excluded from the current round race and ranking.
- A player joining during the final round remains a spectator and is excluded from final rankings.
- Start-scene routing updated so late joiners load the correct current scene instead of always entering the lobby.
- Added a Negative Numbers ON/OFF switch to the lobby host settings.
- Negative numbers are OFF by default, so positive-only play remains the standard setting.
- When enabled, negative questions/answers may appear across the four operations.
- Positive-only Challenge subtraction no longer creates negative answers unless the setting is enabled.
- The negative sign must be entered before the digits.
- Entering a minus sign after digits is rejected as incorrect and the answer is cleared.
- Final Results title and room badge repositioned so the title no longer sits behind Manage/Sound controls.
- Late spectators receive clear waiting messages in the game and result scenes.

VALIDATION
- Server TypeScript build passed.
- Client TypeScript and Vite production build passed.
- Multiplayer test passed for 5-digit room codes, negative setting updates,
  late-join spectator state, and invalid minus-sign ordering.
