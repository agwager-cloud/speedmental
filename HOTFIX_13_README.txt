SPEED MENTAL — HOTFIX 13: NEON RACING LOOP + TEST RACERS
=========================================================

Extract this ZIP directly over the project folder:
C:\Projects\speedmental

What changed
------------
- Replaced the nearby leaderboard with a five-racer animated Neon Class Race.
- Correct answers visibly accelerate racers with boost particles.
- Racer lanes animate when positions change.
- Added OVERTAKE and rival-passed event banners.
- Added a live streak/turbo meter with BOOST, TURBO and ON FIRE levels.
- Added a dynamically selected next rival and answers-needed gap.
- Added three race checkpoints and a final ten-second sprint with finish line.
- Added an individual race card after every round:
  finishing position, correct answers, overtakes, best streak, accuracy and personal best.
- Added temporary host-only test racers in the Lobby: Off / 5 / 10 / 20.
- Test racers use varied speed and accuracy profiles and are clearly marked BOT.
- Test racers default to OFF and can be removed from a later classroom release.
- Existing mouse, touch, keyboard and iPad Safe Mode behaviour is preserved.
- No new sound effects were added in this patch.

Changed files
-------------
client/src/types.ts
client/src/scenes/LobbyScene.ts
client/src/scenes/GameScene.ts
client/src/scenes/RoundResultsScene.ts
client/src/scenes/FinalResultsScene.ts
server/src/types.ts
server/src/index.ts

Deployment
----------
This update changes BOTH client and server code.
Push the source update to GitHub so Render rebuilds the server, then replace the
itch.io HTML5 upload with the separate Hotfix 13 itch.io ZIP.

Recommended test
----------------
1. Host a room.
2. Set Test racers to 10.
3. Start a 30- or 60-second round.
4. Answer with mouse, touch or keyboard.
5. Watch acceleration, overtakes, rival target, turbo meter and final sprint.
6. Check the race card on the Round Complete screen.
7. Return to Lobby and set Test racers to Off before normal classroom use.
