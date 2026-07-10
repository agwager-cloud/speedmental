SPEED MENTAL — HOTFIX 05
Universal Background + Looping Background Music

Install:
1. Stop the development server with Ctrl+C.
2. Extract this ZIP directly over C:\Projects\speedmental
3. Allow Windows to merge folders and replace existing files.
4. Run: npm run dev

No npm install is required.

Changes:
- Adds background.jpg as the 1280x720 background for Lobby, Game,
  Round Results, and Final Results scenes.
- Keeps backgroundTitle.jpg exclusively on the Start scene.
- Adds background.mp3 as continuous looping music across the whole game.
- Music uses one shared playback instance, so it continues through scene changes
  instead of restarting at every scene.
- The existing Sound button now mutes/unmutes the music as well as game tones.
- Browser autoplay restrictions are handled: music starts after the first user
  interaction if playback is initially locked.
- Background music volume is set to 34% so questions and feedback remain clear.

Validation:
- Server TypeScript build passed.
- Client TypeScript and Vite production build passed.
