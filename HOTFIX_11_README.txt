Speed Mental - Hotfix 11
========================

Fixes:
1. iPad itch.io fullscreen typing warning:
   - Detects iPadOS when the game is inside the itch.io iframe.
   - Shows a one-tap iPad Safe Mode launcher.
   - Opens the same game build in a normal top-level browser tab, avoiding iPadOS true-fullscreen tap warnings.
   - Keeps the previous native-input cleanup as a second line of defence.

2. Host Start Over control:
   - Keeps automatic session resume after an accidental refresh.
   - Adds a host-only START OVER button in Lobby, Game, Round Results and Final Results.
   - Requires confirmation.
   - Closes the current room, clears all client sessions and returns every device to the Start scene.

Installation:
- Extract this ZIP directly over C:\Projects\speedmental
- No npm install is required.
- Run: npm run build

Deployment:
- Push the changed source files to GitHub so Render rebuilds the server.
- Replace the current itch.io HTML5 upload with the supplied v4 itch.io ZIP.
