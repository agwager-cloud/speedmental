import Phaser from 'phaser';
import { net } from '../net/NetClient';
import type { RoomSnapshot } from '../types';
import { addButton, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';
import { removeStaleSpeedMentalInputs } from '../ui/domInputGuard';

type SoundEffectOptions = {
  volume?: number;
  channel?: string;
  delayMs?: number;
  duckMusicMs?: number;
  duckVolume?: number;
  seekSeconds?: number;
  exclusive?: boolean;
};

const SOUND_EFFECTS = {
  raceCountdown: 'race_countdown.mp3',
  raceStart: 'race_start.mp3',
  correct: 'correct.mp3',
  speedBoost: 'speed_boost.mp3',
  turbo: 'turbo.mp3',
  onFire: 'on_fire.mp3',
  streakLost: 'streak_lost.mp3',
  overtake: 'overtake.mp3',
  rivalPass: 'rival_pass.mp3',
  carChangesPosition: 'car_changes_position.mp3',
  finalSprint: 'final_sprint.mp3',
  finishLine: 'finish_line.mp3',
  personalBest: 'personal_best.mp3',
  podium: 'podium.mp3'
} as const;

export type SoundEffectKey = keyof typeof SOUND_EFFECTS;

export abstract class BaseScene extends Phaser.Scene {
  private static backgroundMusic?: Phaser.Sound.BaseSound;
  private static waitingForAudioUnlock = false;
  private static readonly musicBaseVolume = 0.30;
  private static musicDuckToken = 0;
  private static mutedState = localStorage.getItem('speedmental_muted') === '1';
  protected snapshot: RoomSnapshot | null = null;
  private topBar?: Phaser.GameObjects.Container;
  private manageOverlay?: Phaser.GameObjects.Container;
  private startOverOverlay?: Phaser.GameObjects.Container;
  private toast?: Phaser.GameObjects.Container;
  private roomCodeTexts: Array<{ text: Phaser.GameObjects.Text; maxWidth: number }> = [];
  private get muted(): boolean { return BaseScene.mutedState; }
  private set muted(value: boolean) { BaseScene.mutedState = value; }
  private sfxChannels = new Map<string, Phaser.Sound.BaseSound>();
  private sfxDelayTimers = new Set<Phaser.Time.TimerEvent>();
  private exclusiveSfx?: Phaser.Sound.BaseSound;

  init(): void {
    // Phaser scene instances are reused. Always seed each new scene entry from
    // the NetClient's current authoritative room instead of retaining a room
    // snapshot from an earlier game.
    this.snapshot = net.snapshot;
    this.roomCodeTexts = [];
    this.sound.mute = this.muted;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.stopAllSoundEffects());
  }

  preload(): void {
    if (!this.textures.exists('background')) {
      this.load.image('background', 'assets/background.jpg');
    }
    if (!this.cache.audio.exists('backgroundMusic')) {
      this.load.audio('backgroundMusic', 'assets/background.mp3');
    }
    if (!this.textures.exists('f1CarsSheet')) {
      this.load.spritesheet('f1CarsSheet', 'assets/f1_cars_sheet.png', {
        frameWidth: 288,
        frameHeight: 96
      });
    }
    (Object.entries(SOUND_EFFECTS) as [SoundEffectKey, string][]).forEach(([key, filename]) => {
      if (!this.cache.audio.exists(key)) {
        this.load.audio(key, `assets/sfx/${filename}`);
      }
    });
  }

  protected bindNetwork(): void {
    // Every scene that uses bindNetwork is a canvas-only scene. Remove any
    // Start-scene native input that survived an interrupted transition and
    // make the canvas the active element before accepting gameplay taps.
    removeStaleSpeedMentalInputs();

    this.snapshot = net.snapshot;
    const onState = (state: RoomSnapshot) => {
      this.snapshot = state;
      this.updateRoomCodeBadges(state.roomCode);
      this.onState(state);
      this.routeForPhase(state);
    };
    const onError = (message: string) => this.showToast(message, COLORS.red);
    const onKicked = (message: string) => {
      this.showToast(message, COLORS.red, 2500);
      this.time.delayedCall(1500, () => this.scene.start('StartScene'));
    };
    const onSessionLost = () => {
      this.showToast('Your previous room is no longer available. Please host or join again.', COLORS.red, 2800);
      this.time.delayedCall(900, () => this.scene.start('StartScene'));
    };
    net.on('state', onState);
    net.on('server_error', onError);
    net.on('kicked', onKicked);
    net.on('session_lost', onSessionLost);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      net.off('state', onState);
      net.off('server_error', onError);
      net.off('kicked', onKicked);
      net.off('session_lost', onSessionLost);
    });
  }

  protected onState(_state: RoomSnapshot): void {}

  protected routeForPhase(state: RoomSnapshot): void {
    const current = this.scene.key;
    const desired = state.phase === 'lobby'
      ? 'LobbyScene'
      : state.phase === 'countdown' || state.phase === 'playing'
        ? 'GameScene'
        : state.phase === 'roundResults'
          ? 'RoundResultsScene'
          : 'FinalResultsScene';
    if (current !== desired) {
      removeStaleSpeedMentalInputs();
      this.scene.start(desired);
    }
  }

  protected drawArcadeBackground(title?: string): void {
    if (this.textures.exists('background')) {
      this.add.image(640, 360, 'background').setDisplaySize(1280, 720);
    } else {
      const fallback = this.add.graphics();
      fallback.fillGradientStyle(0x07143d, 0x0c2f78, 0x07143d, 0x15104c, 1);
      fallback.fillRect(0, 0, 1280, 720);
    }

    if (title) {
      this.add.text(36, 25, title, {
        fontFamily: 'Arial Black, Arial', fontSize: '38px', color: '#ffffff', stroke: '#08184d', strokeThickness: 8
      });
    }
  }


  protected createRoomCodeBadge(x: number, y: number, width = 205): Phaser.GameObjects.Container {
    // Prefer the NetClient's current room. `this.snapshot` can otherwise be a
    // previous room because Phaser reuses scene instances between games.
    const code = net.snapshot?.roomCode || net.roomCode || this.snapshot?.roomCode || '-----';
    const height = 44;
    const shadow = this.add.rectangle(0, 5, width, height, 0x000000, 0.3);
    const bg = this.add.rectangle(0, 0, width, height, 0x102f72, 0.98)
      .setStrokeStyle(3, COLORS.cyan, 0.96);
    const text = this.add.text(0, 0, `ROOM ${code}`, {
      fontFamily: 'Arial Black', fontSize: '20px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 4
    }).setOrigin(0.5);
    fitText(text, width - 18, 20, 15);
    this.roomCodeTexts.push({ text, maxWidth: width - 18 });
    return this.add.container(x, y, [shadow, bg, text]).setDepth(950);
  }

  private updateRoomCodeBadges(roomCode: string): void {
    const code = /^\d{5}$/.test(roomCode) ? roomCode : '-----';
    this.roomCodeTexts = this.roomCodeTexts.filter(({ text }) => text.active);
    for (const { text, maxWidth } of this.roomCodeTexts) {
      text.setText(`ROOM ${code}`);
      fitText(text, maxWidth, 20, 15);
    }
  }

  protected createTopControls(): void {
    this.ensureBackgroundMusic();
    if (this.topBar) this.topBar.destroy(true);
    const items: Phaser.GameObjects.GameObject[] = [];

    // Keep the host controls inside a dedicated top-right strip. The previous
    // wider buttons began around x=707 and sat over scene headings, score text
    // and room-code badges. These compact controls start at x=795 and finish
    // safely inside the 1280px canvas.
    const sound = addButton(this, 1206, 38, 132, 46, this.muted ? '🔇 SOUND' : '🔊 SOUND', () => {
      this.muted = !this.muted;
      localStorage.setItem('speedmental_muted', this.muted ? '1' : '0');
      this.sound.mute = this.muted;
      if (this.muted) {
        this.stopAllSoundEffects();
      } else {
        this.ensureBackgroundMusic();
      }
      const t = sound.getData('labelText') as Phaser.GameObjects.Text;
      t.setText(this.muted ? '🔇 SOUND' : '🔊 SOUND');
    }, 0x23499c, 14);
    items.push(sound);
    if (net.isHost && net.playerId) {
      const startOver = addButton(this, 880, 38, 170, 46, '↻ START OVER', () => this.toggleStartOverOverlay(), COLORS.orange, 14);
      items.push(startOver);
      const manage = addButton(this, 1055, 38, 160, 46, '👥 MANAGE', () => this.toggleManageOverlay(), COLORS.purple, 15);
      items.push(manage);
    }
    this.topBar = this.add.container(0, 0, items).setDepth(1000);
  }

  protected hasBlockingOverlay(): boolean {
    return Boolean(this.manageOverlay || this.startOverOverlay);
  }

  protected ensureBackgroundMusic(): void {
    this.sound.mute = this.muted;

    const startMusic = () => {
      if (!this.cache.audio.exists('backgroundMusic')) return;

      if (!BaseScene.backgroundMusic) {
        BaseScene.backgroundMusic = this.sound.add('backgroundMusic', {
          loop: true,
          volume: BaseScene.musicBaseVolume
        });
      }

      if (!BaseScene.backgroundMusic.isPlaying) {
        BaseScene.backgroundMusic.play();
      }

      this.sound.mute = this.muted;
    };

    if (this.sound.locked) {
      if (!BaseScene.waitingForAudioUnlock) {
        BaseScene.waitingForAudioUnlock = true;
        this.sound.once(Phaser.Sound.Events.UNLOCKED, () => {
          BaseScene.waitingForAudioUnlock = false;
          startMusic();
        });
      }
      return;
    }

    startMusic();
  }

  protected playCorrectTone(): void { if (!this.muted && !this.exclusiveSfx) this.beep(820, 0.06, 0.08); }
  protected playWrongTone(): void { if (!this.muted && !this.exclusiveSfx) this.beep(190, 0.08, 0.12); }
  protected playClickTone(): void { if (!this.muted && !this.exclusiveSfx) this.beep(520, 0.025, 0.035); }

  protected playSoundEffect(key: SoundEffectKey, options: SoundEffectOptions = {}): void {
    const start = () => {
      if (this.muted || this.sound.mute || !this.cache.audio.exists(key)) return;

      // The On Fire announcer is an exclusive celebration. While it is active,
      // ignore other cues instead of cutting the phrase short or stacking audio.
      if (this.exclusiveSfx && !options.exclusive) return;
      if (options.exclusive) this.stopAllSoundEffects();

      const channel = options.channel ?? key;
      this.stopSoundEffectChannel(channel);

      if (options.duckMusicMs && options.duckMusicMs > 0) {
        this.duckBackgroundMusic(options.duckMusicMs, options.duckVolume ?? 0.17);
      }

      const sound = this.sound.add(key, {
        volume: Phaser.Math.Clamp(options.volume ?? 0.82, 0, 1),
        loop: false
      });
      this.sfxChannels.set(channel, sound);
      if (options.exclusive) this.exclusiveSfx = sound;

      const cleanup = () => {
        if (this.sfxChannels.get(channel) === sound) this.sfxChannels.delete(channel);
        if (this.exclusiveSfx === sound) this.exclusiveSfx = undefined;
        if (sound.isPlaying) sound.stop();
        sound.destroy();
      };
      sound.once(Phaser.Sound.Events.COMPLETE, cleanup);
      const started = sound.play({ seek: Math.max(0, options.seekSeconds ?? 0) });
      if (!started) cleanup();
    };

    if ((options.delayMs ?? 0) > 0) {
      const timer = this.time.delayedCall(options.delayMs!, () => {
        this.sfxDelayTimers.delete(timer);
        start();
      });
      this.sfxDelayTimers.add(timer);
    } else {
      start();
    }
  }

  protected stopSoundEffectChannel(channel: string): void {
    const sound = this.sfxChannels.get(channel);
    if (!sound) return;
    this.sfxChannels.delete(channel);
    if (this.exclusiveSfx === sound) this.exclusiveSfx = undefined;
    if (sound.isPlaying) sound.stop();
    sound.destroy();
  }

  protected stopAllSoundEffects(): void {
    this.sfxDelayTimers.forEach((timer) => timer.remove(false));
    this.sfxDelayTimers.clear();
    [...this.sfxChannels.keys()].forEach((channel) => this.stopSoundEffectChannel(channel));
  }

  private duckBackgroundMusic(durationMs: number, duckVolume: number): void {
    const music = BaseScene.backgroundMusic;
    if (!music) return;

    const token = ++BaseScene.musicDuckToken;
    (music as unknown as { setVolume: (value: number) => void })
      .setVolume(Math.min(BaseScene.musicBaseVolume, duckVolume));
    window.setTimeout(() => {
      if (token !== BaseScene.musicDuckToken || !BaseScene.backgroundMusic) return;
      (BaseScene.backgroundMusic as unknown as { setVolume: (value: number) => void })
        .setVolume(BaseScene.musicBaseVolume);
    }, durationMs);
  }

  private beep(frequency: number, gain: number, duration: number): void {
    try {
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const volume = ctx.createGain();
      osc.frequency.value = frequency;
      volume.gain.value = gain;
      osc.connect(volume); volume.connect(ctx.destination);
      osc.start();
      volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.stop(ctx.currentTime + duration);
      osc.addEventListener('ended', () => void ctx.close());
    } catch { /* audio is optional */ }
  }

  private toggleManageOverlay(): void {
    if (this.manageOverlay) {
      this.manageOverlay.destroy(true);
      this.manageOverlay = undefined;
      return;
    }
    const snap = this.snapshot ?? net.snapshot;
    if (!snap) return;
    const blocker = this.add.rectangle(640, 360, 1280, 720, 0x000000, 0.72).setInteractive();
    const panel = addPanel(this, 640, 360, 960, 590, 0.98);
    const title = this.add.text(640, 94, 'MANAGE PLAYERS', { fontFamily: 'Arial Black', fontSize: '34px', color: '#ffffff' }).setOrigin(0.5);
    const close = addButton(this, 1040, 94, 120, 44, 'CLOSE', () => this.toggleManageOverlay(), COLORS.red, 16);
    const children: Phaser.GameObjects.GameObject[] = [blocker, panel, title, close];
    const players = [...snap.players].sort((a, b) => a.name.localeCompare(b.name));
    players.forEach((p, index) => {
      const col = index >= 20 ? 1 : 0;
      const row = index % 20;
      const x = 360 + col * 420;
      const y = 140 + row * 23.5;
      const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
      children.push(this.add.circle(x - 140, y, 8, color));
      const name = this.add.text(x - 124, y, `${p.name}${p.isHost ? ' (Host)' : ''}`, { fontFamily: 'Arial', fontSize: '16px', color: p.connected ? '#ffffff' : '#aeb7d4' }).setOrigin(0, 0.5);
      fitText(name, 220, 16, 12);
      children.push(name);
      if (!p.isHost) {
        const remove = addButton(this, x + 130, y, 88, 20, 'REMOVE', () => {
          net.send({ type: 'kick_player', playerId: p.id });
          this.toggleManageOverlay();
        }, COLORS.red, 11);
        children.push(remove);
      }
    });
    this.manageOverlay = this.add.container(0, 0, children).setDepth(2000);
  }

  private toggleStartOverOverlay(): void {
    if (this.startOverOverlay) {
      this.startOverOverlay.destroy(true);
      this.startOverOverlay = undefined;
      return;
    }

    if (!net.isHost || !net.playerId) return;
    if (this.manageOverlay) {
      this.manageOverlay.destroy(true);
      this.manageOverlay = undefined;
    }

    const blocker = this.add.rectangle(640, 360, 1280, 720, 0x000000, 0.76).setInteractive();
    const panel = addPanel(this, 640, 360, 700, 330, 0.99);
    const title = this.add.text(640, 258, 'START OVER?', {
      fontFamily: 'Arial Black', fontSize: '38px', color: '#ffffff',
      stroke: '#071943', strokeThickness: 7
    }).setOrigin(0.5);
    const message = this.add.text(640, 335,
      'This closes the current room for everyone and returns every device to the Start screen.\nUse this when you want a completely new room code and game.', {
        fontFamily: 'Arial', fontSize: '22px', color: '#dcecff', align: 'center',
        lineSpacing: 8, wordWrap: { width: 600 }
      }).setOrigin(0.5);
    const cancel = addButton(this, 500, 455, 220, 58, 'CANCEL', () => this.toggleStartOverOverlay(), COLORS.blue, 20);
    const confirm = addButton(this, 780, 455, 250, 58, 'CLOSE ROOM', () => {
      confirm.disableInteractive();
      const label = confirm.getData('labelText') as Phaser.GameObjects.Text | undefined;
      label?.setText('CLOSING…');
      net.send({ type: 'close_room' });
    }, COLORS.red, 20);

    this.startOverOverlay = this.add.container(0, 0, [blocker, panel, title, message, cancel, confirm]).setDepth(2100);
  }

  protected showToast(message: string, color = COLORS.blue, duration = 1800): void {
    this.toast?.destroy(true);
    const width = Math.min(760, Math.max(340, message.length * 11));
    const bg = this.add.rectangle(640, 655, width, 54, color, 0.96).setStrokeStyle(3, COLORS.white, 0.9);
    const text = this.add.text(640, 655, message, { fontFamily: 'Arial Black', fontSize: '20px', color: '#ffffff', align: 'center' }).setOrigin(0.5);
    this.toast = this.add.container(0, 0, [bg, text]).setDepth(3000);
    this.tweens.add({ targets: this.toast, y: -8, duration: 160, yoyo: true });
    this.time.delayedCall(duration, () => { this.toast?.destroy(true); this.toast = undefined; });
  }
}
