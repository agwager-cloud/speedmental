SPEED MENTAL — HOTFIX 18
Accuracy tie-break and final ranking logic

NEW RANKING RULES
Final overall rankings:
1. Highest total score
2. Highest overall accuracy
3. Fewest total attempts
4. Alphabetical order only as the final fallback

Round and live-race rankings:
1. Highest round score
2. Highest round accuracy
3. Highest overall score
4. Highest overall accuracy
5. Alphabetical order only as the final fallback

WHAT CHANGED
- Server now records total attempts and each round's attempt count for humans and test bots.
- Prefix input such as a leading negative sign is not counted as a completed attempt.
- Correct and incorrect completed answers are counted consistently.
- Live race, Round Results, podium, Top 10 and Full Class Results use the new accuracy tie-break rules.
- Round Top 10 displays each player's round accuracy.
- Final Top 10 and podium display overall accuracy.
- Full Class Round Breakdown now includes an ACC column while preserving TOTAL and all four round scores.

FILES INCLUDED
- server/src/index.ts
- server/src/types.ts
- client/src/types.ts
- client/src/utils/ranking.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts

DEPLOYMENT
This update changes both the client and server.
Push the source hotfix to GitHub so Render rebuilds the server, then replace the itch.io HTML5 upload.
