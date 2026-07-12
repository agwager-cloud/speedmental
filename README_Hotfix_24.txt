Speed Mental — Hotfix 24: Music Mix + F1 Title Background

Apply over:
C:\Projects\speedmental

Changes:
- Raises looping background.mp3 base volume from 24% to 30%.
- Keeps background music ducking between 13% and 20% during sound effects.
- Replaces client/public/assets/backgroundTitle.jpg with the new F1-car title artwork.
- No gameplay or server logic changes.

Files changed:
- client/src/scenes/BaseScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts
- client/public/assets/backgroundTitle.jpg

After extracting, build locally with:
cd C:\Projects\speedmental
npm run build

Render/server redeployment is not required because this is client-only.
Upload the separately supplied itch.io ZIP to the existing itch.io project.
