Speed Mental — Hotfix 10
========================

Purpose
-------
Prevent the iPadOS/itch.io fullscreen warning:
"It looks like you are typing while in full screen"
from appearing during gameplay.

Changed files
-------------
client/src/ui/domInputGuard.ts   (new)
client/src/scenes/StartScene.ts
client/src/scenes/BaseScene.ts
client/src/main.ts
README_HOTFIX_10.txt

What changed
------------
- Explicitly blur, disable and remove the Start-scene HTML inputs before any
  canvas-only scene begins.
- Transfer focus to the non-editable Phaser canvas after cleanup.
- Blur the name and room-code fields as soon as Host Game or Join Game is
  pressed, while retaining the ability to re-enable them after a server error.
- Remove focus, blur and input listeners during Start-scene shutdown.
- Cancel outstanding requestAnimationFrame and delayed keyboard-layout timers.
- Add a defensive canvas touch/pointer guard so gameplay taps cannot be sent
  while Safari still considers a native text field active.
- Keep intentional taps inside the Start-scene text boxes working normally.

Install
-------
Extract this ZIP over:
C:\Projects\speedmental

No dependency changes were made, so npm install is not required.

Testing
-------
1. Run npm run dev.
2. On iPad Safari, enter a name and host/join.
3. Start a round and rapidly tap the Phaser keypad.
4. Test itch.io embedded mode, fullscreen, exit fullscreen, then re-enter.
5. Confirm the typing-security warning does not return.
