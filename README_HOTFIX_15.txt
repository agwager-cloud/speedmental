SPEED MENTAL — HOTFIX 15
Formula-style car sprite upgrade

WHAT CHANGED
- Replaced the simple neon tracker cars with a clean arcade Formula-style sprite sheet.
- Added 12 colourful side-view race car liveries.
- Cars now render from a compact sprite sheet asset in the LIVE / NEON CLASS RACE panel.
- No flip was required because the cars already face right in the supplied sprite sheet.
- Racing logic, scoring and server behaviour are unchanged.

FILES INCLUDED IN SOURCE HOTFIX
- client/src/scenes/BaseScene.ts
- client/src/scenes/GameScene.ts
- client/public/assets/f1_cars_sheet.png

DEPLOYMENT
- Client-only change.
- No Render / server deployment required.
- Replace the current itch.io HTML5 upload with the included itch.io ZIP after local testing.
