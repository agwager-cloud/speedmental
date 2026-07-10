import Phaser from 'phaser';
import { StartScene } from './scenes/StartScene';
import { LobbyScene } from './scenes/LobbyScene';
import { GameScene } from './scenes/GameScene';
import { RoundResultsScene } from './scenes/RoundResultsScene';
import { FinalResultsScene } from './scenes/FinalResultsScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#07143d',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720
  },
  dom: { createContainer: true },
  input: { activePointers: 4 },
  render: { antialias: true, pixelArt: false, roundPixels: true },
  scene: [StartScene, LobbyScene, GameScene, RoundResultsScene, FinalResultsScene]
});
