Speed Mental — Hotfix 25: Room Code + Connection Reliability

Apply over:
C:\Projects\speedmental

IMPORTANT DEPLOYMENT ORDER
1. Extract this hotfix over the current project.
2. Test locally with npm run dev.
3. Build both client and server with npm run build.
4. Push the server/source update to GitHub and wait for Render to finish deploying.
5. Only after Render is live, upload the supplied itch.io v18 ZIP.

Fixes included
- Fixes room-code badges showing an older room code on some reused Phaser scenes.
- Room-code badges now begin from the current NetClient room and update from every authoritative state.
- Rejects stale state packets from a different room or player identity.
- Prevents one WebSocket from remaining attached to two rooms after an automatic resume followed by a new Host/Join request.
- Adds request IDs so stale resume responses cannot override a newer room join.
- Replays interrupted Host/Join requests safely without creating duplicate players or duplicate rooms.
- Normalises pasted room codes before lookup.
- Keeps Hotfix 24's 30% music volume and 13–20% ducking mix.
- Includes the F1-car backgroundTitle.jpg and a cache-busted title-image request.

Changed files
- client/src/net/NetClient.ts
- client/src/scenes/BaseScene.ts
- client/src/scenes/StartScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts
- client/src/types.ts
- client/public/assets/backgroundTitle.jpg
- server/src/index.ts
- server/src/types.ts

Local test
cd C:\Projects\speedmental
npm run dev

Production build
cd C:\Projects\speedmental
npm run build

Render is required for this hotfix because the WebSocket server protocol and room ownership logic changed.
