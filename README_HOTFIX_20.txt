SPEED MENTAL — HOTFIX 20
Countdown audio sync, round-end audio, connection reliability, and Render cold-start handling

WHAT CHANGED

1. COUNTDOWN AUDIO / VISUAL SYNC
- The countdown graphic now follows the exact timing of race_countdown.mp3.
- The visual changes 3 -> 2 -> 1 -> GO at the audio cue points.
- Late countdown joins seek into the sound instead of restarting it from the beginning.

2. ROUND-END AUDIO
- finish_line.mp3 now plays at the end of every round.
- Phaser reuses scene instances, so the round-results sound flag is reset whenever the scene starts.
- Final podium audio is also reset correctly after Play Again.

3. MULTIPLAYER REFRESH / RECONNECT RELIABILITY
- A delayed close event from an old browser socket can no longer disconnect a newer resumed socket.
- Refreshing the host browser no longer immediately transfers host to another player.
- The original host has a 20-second reconnect grace period.
- If the host does not return, host transfers to the oldest connected human player.
- Replaced sockets are retired safely.
- Server heartbeat checks remove genuinely dead connections.
- Attempts include the question ID so delayed input from an older question cannot affect a newer question.
- Gameplay input pauses visibly while reconnecting and requests a fresh authoritative state after reconnection.

4. FREE RENDER SERVER WAKE-UP
- Host and Join buttons are disabled until the server connection is ready.
- The Start scene explains that the free server can take up to 60 seconds to wake.
- An HTTP health request and repeated WebSocket attempts wake the service.
- The connection attempt and room-request timeout windows were extended to 70 seconds.
- Reconnection continues automatically even after the 60-second message.

5. SOUND TOGGLE RELIABILITY
- Mute state is now shared across every Phaser scene.
- Changing scenes can no longer accidentally unmute background music or sound effects.

FILES CHANGED
- client/src/net/NetClient.ts
- client/src/scenes/BaseScene.ts
- client/src/scenes/FinalResultsScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/StartScene.ts
- client/src/types.ts
- server/src/index.ts
- server/src/types.ts

DEPLOYMENT
- Client and server files changed.
- Push the source update to GitHub so Render rebuilds the server.
- After Render is live, replace the itch.io HTML5 upload with the supplied itch.io ZIP.
