SPEED MENTAL — HOTFIX 19
Race sound effects and audio mixing

WHAT CHANGED
- Added all 14 supplied race/gameplay sound effects.
- Sound effects are peak-balanced and compressed to a compact 128 kbps game format.
- Background music volume is reduced slightly and automatically ducked during important effects.
- Repeated effects use controlled audio channels so rapid answers do not create a wall of overlapping sound.
- Pressing SOUND to mute immediately stops active sound effects and mutes the looped music.

EVENT MAPPING
- race_countdown.mp3: once at the start of every 3-second round countdown
- race_start.mp3: when the countdown changes to active gameplay
- correct.mp3: ordinary correct answers
- speed_boost.mp3: when a streak first reaches 3
- turbo.mp3: when a streak first reaches 5
- on_fire.mp3: when a streak first reaches 8
- streak_lost.mp3: incorrect answer after a streak of 3 or more
- overtake.mp3: the local player moves ahead in the race
- rival_pass.mp3: another racer passes the local player
- car_changes_position.mp3: nearby field order changes without a local overtake (cooldown applied)
- final_sprint.mp3: once when the final 10 seconds begin
- finish_line.mp3: when the Round Results scene opens
- personal_best.mp3: after the finish sound when the local player beats their previous best
- podium.mp3: when the Final Results podium opens

FILES INCLUDED
- client/src/scenes/BaseScene.ts
- client/src/scenes/GameScene.ts
- client/src/scenes/RoundResultsScene.ts
- client/src/scenes/FinalResultsScene.ts
- client/public/assets/sfx/*.mp3 (14 files)

DEPLOYMENT
- Client-only update.
- No Render/server deployment is required.
- Replace the current itch.io HTML5 build with the included itch.io ZIP after local testing.
