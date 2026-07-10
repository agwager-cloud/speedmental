SPEED MENTAL — HOTFIX 09
Fullscreen and Mobile Canvas Centre Fix

Changed files:
- client/index.html
- client/src/main.ts

What this fixes:
- Keeps the 1280x720 game canvas centred in itch.io fullscreen.
- Keeps the canvas centred on phone and tablet landscape screens.
- Removes stale Phaser left/top margins after iframe or viewport resizing.
- Refreshes the Phaser scale after resize, orientation, fullscreen, page restore,
  and delayed itch.io iframe layout changes.
- Preserves the responsive Start-scene HTML input anchoring.

Install:
1. Stop the local game with Ctrl+C.
2. Extract this ZIP over C:\Projects\speedmental.
3. Allow Windows to replace the two files.
4. Run: npm run dev

No npm install is required.

To update itch.io after testing:
1. Run: npm run build -w client
2. Zip the CONTENTS of client\dist (index.html must be at ZIP root).
3. Replace the existing itch.io upload with the rebuilt ZIP.
