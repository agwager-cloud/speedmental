SPEED MENTAL — HOTFIX 21
Countdown polish, protected On Fire audio, lobby layout, and new Personal Best sound

WHAT CHANGED
- Moved the HOST SETTINGS heading and settings rows down inside the lobby frame.
- Shortened the server countdown to 3.6 seconds to match race_countdown.mp3 exactly.
- Increased the server game tick precision to 50 ms so GO transitions into gameplay promptly.
- Made on_fire.mp3 exclusive: while it plays, other game sound effects and keypad beeps cannot interrupt or cut it off.
- Replaced personal_best.mp3 with the newly supplied, more distinct sound.
- Widened the Manage Players overlay from 850 px to 960 px so player dots and controls sit comfortably inside the frame.

FILES INCLUDED IN SOURCE HOTFIX
- client/src/scenes/BaseScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/LobbyScene.ts
- client/public/assets/sfx/personal_best.mp3
- server/src/index.ts
- README_HOTFIX_21.txt

DEPLOYMENT
- Server and client files changed.
- Push the source hotfix to GitHub so Render deploys the new server countdown timing.
- After Render is live, replace the current itch.io HTML5 upload with the included itch.io ZIP.
