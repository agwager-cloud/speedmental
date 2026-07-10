import Phaser from 'phaser';
import { StartScene } from './scenes/StartScene';
import { LobbyScene } from './scenes/LobbyScene';
import { GameScene } from './scenes/GameScene';
import { RoundResultsScene } from './scenes/RoundResultsScene';
import { FinalResultsScene } from './scenes/FinalResultsScene';
import { blurNativeTextEntry, isSpeedMentalInputTarget } from './ui/domInputGuard';
import { installIPadFullscreenGuard, showIPadSafeLaunchIfNeeded } from './ui/iPadSafeMode';

const gameHost = document.getElementById('game');
if (!gameHost) {
  throw new Error('Speed Mental could not find the #game container.');
}

installIPadFullscreenGuard();

if (!showIPadSafeLaunchIfNeeded()) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: gameHost,
    width: 1280,
    height: 720,
    backgroundColor: '#07143d',
    scale: {
      mode: Phaser.Scale.FIT,
      // CSS grid centres the rendered canvas. Keeping Phaser from adding its own
      // margins avoids stale left offsets when itch.io changes the iframe into
      // fullscreen mode or a phone browser changes its viewport dimensions.
      autoCenter: Phaser.Scale.NO_CENTER,
      width: 1280,
      height: 720,
      expandParent: true
    },
    dom: { createContainer: true },
    input: { activePointers: 4 },
    render: { antialias: true, pixelArt: false, roundPixels: true },
    scene: [StartScene, LobbyScene, GameScene, RoundResultsScene, FinalResultsScene]
  });

  let refreshFrame = 0;
  let refreshTimers: number[] = [];

  /**
   * itch.io fullscreen and mobile browsers can update the iframe / viewport over
   * several frames. Refresh immediately and again after the delayed layout steps
   * so the 16:9 canvas remains centred instead of retaining an old left margin.
   */
  const refreshGameLayout = (): void => {
    window.cancelAnimationFrame(refreshFrame);
    refreshTimers.forEach((timer) => window.clearTimeout(timer));
    refreshTimers = [];

    const refresh = () => {
      if (!game.isBooted) return;
      game.scale.refresh();
    };

    refreshFrame = window.requestAnimationFrame(refresh);
    for (const delay of [60, 180, 420, 800]) {
      refreshTimers.push(window.setTimeout(refresh, delay));
    }
  };

  window.addEventListener('resize', refreshGameLayout, { passive: true });
  window.addEventListener('orientationchange', refreshGameLayout, { passive: true });
  window.addEventListener('pageshow', refreshGameLayout, { passive: true });
  document.addEventListener('fullscreenchange', refreshGameLayout);
  document.addEventListener('webkitfullscreenchange', refreshGameLayout);

  // Canvas taps should never be delivered while Safari still considers one of
  // the Start-scene text boxes active. Keep intentional taps inside the text
  // fields untouched, but release native typing focus everywhere else.
  const releaseTextFocusOutsideInputs = (event: Event): void => {
    if (!isSpeedMentalInputTarget(event.target)) blurNativeTextEntry();
  };
  document.addEventListener('pointerdown', releaseTextFocusOutsideInputs, { capture: true, passive: true });
  document.addEventListener('touchstart', releaseTextFocusOutsideInputs, { capture: true, passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshGameLayout();
  });

  if ('ResizeObserver' in window) {
    const viewportObserver = new ResizeObserver(refreshGameLayout);
    viewportObserver.observe(gameHost);
    viewportObserver.observe(document.documentElement);
  }

  // Run once after Phaser and the browser have both completed their first layout.
  game.events.once(Phaser.Core.Events.READY, refreshGameLayout);
}
