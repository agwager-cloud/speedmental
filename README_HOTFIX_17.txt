SPEED MENTAL — HOTFIX 17
Merged Formula cars with Hotfix 14 layouts

WHAT WAS FIXED
- Restored the Hotfix 14 Round Results alignment for Rounds 1–4.
- Restored the host Full Class Round Breakdown for up to 40 players.
- The full breakdown shows Rank, Player, Total, R1 Addition, R2 Subtraction, R3 Multiplication and R4 Division.
- Each player's strongest round score is highlighted in green; tied strongest rounds are all highlighted.
- Merged the Formula-style car sprite sheet into the latest layout branch instead of the older racing-loop branch.
- Cars remain facing right.
- Moved the yellow/white direction chevrons to the right side of the cars and made them point right.
- Lowered the countdown caption in every round so it clears the countdown circle.
- Confirmed these layouts are duration-independent and therefore use the same positions for 30-second and 60-second rounds.

FILES INCLUDED IN SOURCE HOTFIX
- client/src/scenes/BaseScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts
- client/public/assets/f1_cars_sheet.png

DEPLOYMENT
- Client-only update.
- No Render/server deployment required.
- Replace the itch.io HTML5 upload with the included v10 ZIP after local testing.
