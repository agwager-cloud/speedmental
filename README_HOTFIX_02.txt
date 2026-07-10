SPEED MENTAL — HOTFIX 02
Lobby, game layout, keypad and difficulty rebalance

INSTALL
1. Stop the running game with Ctrl+C.
2. Extract this ZIP directly over:
   C:\Projects\speedmental
3. Allow Windows to replace the existing files.
4. Restart with:
   npm run dev

You do NOT need to run npm install again.

FILES REPLACED
- client/src/scenes/LobbyScene.ts
- client/src/scenes/GameScene.ts
- server/src/index.ts

CHANGES
- Rebuilt the lobby into separate player-grid and host-settings columns.
- Added a clear gutter so the eighth player column cannot overlap the settings pane.
- Re-spaced and resized all 40 player cards into a clean 8 × 5 grid.
- Re-aligned room information, player count, settings text, buttons, round list and Start button.
- Rebuilt the game scene so the timer, question, answer, feedback and keypad no longer overlap.
- Moved the server-synchronised timer to the top of the main play panel.
- Rebuilt the keypad in conventional order:
    7 8 9
    4 5 6
    1 2 3
    − 0 Backspace
    Clear All
- Added a working negative-answer button and server validation for leading negative signs.
- Widened and re-aligned the live class race panel and nearby-player rows.
- Rebalanced difficulties:
  Foundation: digits 0–5 for addition, very simple subtraction, and 2/5/10 multiplication and division facts.
  Standard: equivalent to the previous Foundation level.
  Challenge: equivalent to the previous Standard level, with negative subtraction answers included.
- Foundation displays 2, 5 & 10 tables as a fixed setting.

VALIDATION
- Server TypeScript build passed.
- Client TypeScript and Vite production build passed.
