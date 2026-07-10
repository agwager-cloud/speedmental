SPEED MENTAL HOTFIX 08 — PRODUCTION SERVER CONFIGURATION

This update configures production client builds to connect to:
wss://speedmental.onrender.com

Install:
1. Stop the local game with Ctrl+C.
2. Extract this ZIP over C:\Projects\speedmental.
3. Allow Windows to merge the client folder.
4. Run: npm run build -w client

Local development remains unchanged because this setting is used only by production builds.
