SPEED MENTAL — HOTFIX 14
Race Layout Polish + Full Class Round Breakdown

CHANGED FILES
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts

WHAT CHANGED
1. Game race panel
- Moved the race event banner into its own protected gap.
- Shifted and tightened the five racer lanes so the first-place racer cannot cover the banner.
- Reduced banner pulse scaling and raised its draw depth.
- Preserved clear separation from the rival card and checkpoint line.

2. Round 1–4 results layout
- Moved every round title safely inside the main frame.
- Added fit-to-width handling for long headings such as Multiplication.
- Shifted the status, Top 10, race card and list down into the available space.
- Tightened row spacing while preserving readability and the bottom host button area.

3. Host View All 40 analysis table
- Replaced the four narrow result lists with two readable 20-player tables.
- Shows rank, player name, overall total, and each individual round score.
- Round columns are labelled R1 +, R2 −, R3 × and R4 ÷.
- Each player's strongest completed round is highlighted green.
- Tied best rounds are all highlighted.
- Bots remain clearly marked [BOT].
- Alternating rows, podium borders and the host row improve scanability.
- Designed for 1280x720 laptop and iPad use; the all-40 table is intentionally compact on phones.

DEPLOYMENT
This is a client-only update. No server source files or message formats changed.
Render does NOT need to be redeployed.

LOCAL TEST
1. Extract this ZIP over C:\Projects\speedmental
2. Run: npm run build
3. Run: npm run dev
4. Test a game with 20 test racers.
5. Check the race banner, all four Round Results headings, and View All 40.
6. Upload the separate itch.io v7 ZIP after local confirmation.
