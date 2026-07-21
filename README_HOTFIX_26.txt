SPEED MENTAL — HOTFIX 26
School Network + Render Wake/Connection Reliability

APPLY OVER
C:\Projects\speedmental

WHAT WAS INVESTIGATED
- The existing client opened a WebSocket and also sent a background GET request to the server root.
- Normal school-browser extensions can block background requests even when InPrivate/Incognito works.
- Host and Join were disabled until the socket had already connected, so the teacher could not start a clear 60–100 second classroom connection process.
- Each WebSocket attempt could remain pending for 70 seconds without controlled shorter retries.
- If VITE_SERVER_URL was missing during a production build, the fallback could use the itch.io iframe hostname with port 2567 instead of the real Render server.
- The first authoritative room state needed its own guard so a successful connection could not remain stuck on the Start scene.

FIXES INCLUDED
- Adds neutral GET /api/status and keeps GET/HEAD /health plus GET/HEAD / for monitoring and compatibility.
- Background status requests are best-effort only. A blocked fetch does not stop the real secure WebSocket connection.
- Host and Join can now be pressed while Render is asleep; the request is queued and sent automatically when the socket opens.
- Allows a full 100-second classroom connection window from the teacher's Host/Join press.
- Uses controlled 15-second WebSocket attempts with automatic retry during the wake window.
- Preserves idempotent Host/Join request IDs so reconnects cannot create duplicate rooms or duplicate players.
- Extends the server request replay cache to three minutes, safely beyond the classroom wait window.
- Adds a separate 20-second initial-room-state guard after the server accepts the player.
- Ignores delayed responses from a classroom request the teacher has already cancelled or timed out.
- Production builds always fall back to wss://speedmental.onrender.com, never the itch.io iframe hostname.
- Localhost and private-LAN phone/iPad testing still use the local server on port 2567 when no production environment value is supplied.
- Adds a stable Start-scene progress panel with elapsed time and teacher-friendly 60–100 second wording.
- Native name/code inputs are hidden and locked while connecting, preventing keyboard/layout movement on phones and iPads.
- After 100 seconds, the Start scene gives a clear InPrivate/Incognito and school-IT message and safely enables Host/Join again.

VALIDATION COMPLETED
- Server TypeScript build passed.
- Client TypeScript build passed.
- Vite production build passed.
- GET /api/status returned HTTP 200 locally.
- HEAD /health returned HTTP 200 locally.
- A host room was created successfully.
- Replaying the same Host request reused the same room code.
- A second player joined the room successfully.
- The production bundle contains the Render WebSocket URL and /api/status endpoint.

DEPLOYMENT ORDER
1. Extract this hotfix over C:\Projects\speedmental.
2. Run the local/build checks if desired:

   cd C:\Projects\speedmental
   npm install
   npm run build

3. Push the source and server update:

   git add .
   git commit -m "Improve school network and Render wake handling"
   git push

4. Wait for Render at https://speedmental.onrender.com to finish deploying successfully.
5. Upload the separately supplied speed-mental-hotfix-26-itchio.zip to the existing itch.io HTML5 project.

No new Render environment variables are required.
