Speed Mental — Hotfix 12
Layout cleanup, clearer room codes and physical keyboard input

Install
-------
1. Close the local dev server if it is running.
2. Extract this ZIP directly over:
   C:\Projects\speedmental
3. Allow Windows to replace the included files.
4. Run the game normally with npm run dev.

Changed files
-------------
- client/src/scenes/BaseScene.ts
- client/src/scenes/LobbyScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts

Changes
-------
- Repositioned and reduced the width of the host Start Over, Manage and Sound
  controls so they no longer cover scene headings, score text or room codes.
- Reworked the top layout in Lobby, Round Results and Final Results.
- Moved the in-round room code above the Live Class Race panel.
- Increased the room-code badge height, border and font size on every game scene.
- Added physical keyboard answer input during active rounds.
- Number-row and numeric-keypad digits enter answers.
- Minus / numeric-keypad subtract enters a negative sign.
- Backspace removes the last character.
- Delete or Escape clears the complete answer.
- Mouse, touch keypad and physical keyboard input can be mixed freely.
- Keyboard input uses the existing answer-validation path and does not create or
  focus an HTML input, preserving the iPad Safe Mode fullscreen fix.
- Keyboard input is disabled while spectating, outside an active round, or while
  a Manage Players / Start Over confirmation overlay is open.

Deployment
----------
This is a client-only update. Render does not need to be redeployed.
After local testing, upload the separate itch.io v5 ZIP as the replacement
HTML5 build.

Build verification
------------------
- Server TypeScript production build: passed
- Client TypeScript + Vite production build: passed
