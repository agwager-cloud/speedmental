import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { PlayerSummary, RoomSnapshot } from '../types';
import { addButton, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';
import { compareRoundPlayers } from '../utils/ranking';


const COUNTDOWN_DURATION_MS = 3_600;
const COUNTDOWN_AUDIO_LENGTH_MS = 3_600;
const COUNTDOWN_STEP_MS = 900;

type InputResult = {
  status: 'prefix' | 'correct' | 'incorrect';
  input: string;
  roundScore: number;
  totalScore: number;
  currentStreak: number;
  bestStreak: number;
  roundOvertakes: number;
  roundAttempts: number;
  question?: { id: string; text: string; answerLength: number };
};

type RaceVisual = {
  playerId: string;
  container: Phaser.GameObjects.Container;
  row: Phaser.GameObjects.Rectangle;
  rankCircle: Phaser.GameObjects.Arc;
  rankText: Phaser.GameObjects.Text;
  nameText: Phaser.GameObjects.Text;
  scoreText: Phaser.GameObjects.Text;
  botBadge: Phaser.GameObjects.Text;
  racer: Phaser.GameObjects.Container;
  flame: Phaser.GameObjects.Triangle;
  carImage: Phaser.GameObjects.Image;
  color: number;
};

export class GameScene extends BaseScene {
  private questionText?: Phaser.GameObjects.Text;
  private answerText?: Phaser.GameObjects.Text;
  private feedbackText?: Phaser.GameObjects.Text;
  private timerText?: Phaser.GameObjects.Text;
  private timerBar?: Phaser.GameObjects.Rectangle;
  private timerBarMax = 580;
  private scoreText?: Phaser.GameObjects.Text;
  private roundText?: Phaser.GameObjects.Text;
  private countdownLayer?: Phaser.GameObjects.Container;
  private spectatorLayer?: Phaser.GameObjects.Container;
  private answerInput = '';
  private lastQuestionId = '';
  private phase = '';
  private isSpectating = false;
  private keyboardHandler?: (event: KeyboardEvent) => void;

  private raceVisuals = new Map<string, RaceVisual>();
  private previousScores = new Map<string, number>();
  private previousMyRank: number | null = null;
  private lastRaceRoundIndex = -1;
  private positionText?: Phaser.GameObjects.Text;
  private streakText?: Phaser.GameObjects.Text;
  private turboStatusText?: Phaser.GameObjects.Text;
  private turboSegments: Phaser.GameObjects.Rectangle[] = [];
  private rivalNameText?: Phaser.GameObjects.Text;
  private rivalGapText?: Phaser.GameObjects.Text;
  private checkpointText?: Phaser.GameObjects.Text;
  private eventBanner?: Phaser.GameObjects.Container;
  private eventBannerBg?: Phaser.GameObjects.Rectangle;
  private eventBannerText?: Phaser.GameObjects.Text;
  private finishLine?: Phaser.GameObjects.Container;
  private finalSprintActive = false;
  private raceEventActive = false;
  private raceEventTimer?: Phaser.Time.TimerEvent;
  private lastKnownStreak = 0;
  private lastCountdownSoundRound = -1;
  private lastRaceStartSoundRound = -1;
  private previousVisibleOrder = '';
  private lastPositionChangeSoundAt = 0;

  constructor() { super('GameScene'); }

  create(): void {
    // Phaser reuses scene instances. Reset per-entry audio and input state so a
    // brand-new room beginning again at Round 1 still receives its countdown.
    this.phase = '';
    this.answerInput = '';
    this.lastQuestionId = '';
    this.lastCountdownSoundRound = -1;
    this.lastRaceStartSoundRound = -1;
    this.drawArcadeBackground();

    addPanel(this, 420, 392, 780, 604, 0.88);
    addPanel(this, 1030, 405, 420, 570, 0.94);

    this.roundText = this.add.text(42, 32, 'ROUND', {
      fontFamily: 'Arial Black', fontSize: '29px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 7
    });
    this.scoreText = this.add.text(778, 38, 'SCORE 0', {
      fontFamily: 'Arial Black', fontSize: '27px', color: '#ffffff',
      stroke: '#071943', strokeThickness: 5
    }).setOrigin(1, 0.5);
    this.createRoomCodeBadge(1030, 99, 220);

    this.timerText = this.add.text(420, 116, 'TIME 1:00', {
      fontFamily: 'Arial Black', fontSize: '25px', color: '#ffffff',
      stroke: '#071943', strokeThickness: 5
    }).setOrigin(0.5);
    this.add.rectangle(420, 148, this.timerBarMax + 8, 22, 0x153778, 1)
      .setStrokeStyle(3, 0xffffff, 0.72);
    this.timerBar = this.add.rectangle(420 - this.timerBarMax / 2, 148, this.timerBarMax, 14, COLORS.green)
      .setOrigin(0, 0.5);

    this.add.text(420, 184, 'SOLVE IT!', {
      fontFamily: 'Arial Black', fontSize: '22px', color: '#7eeaff'
    }).setOrigin(0.5);
    this.questionText = this.add.text(420, 236, 'Ready?', {
      fontFamily: 'Arial Black', fontSize: '62px', color: '#ffffff',
      stroke: '#122663', strokeThickness: 11, align: 'center'
    }).setOrigin(0.5);

    this.add.rectangle(420, 307, 560, 66, 0x071943, 0.72)
      .setStrokeStyle(3, COLORS.cyan, 0.6);
    this.answerText = this.add.text(420, 307, ' ', {
      fontFamily: 'Arial Black', fontSize: '43px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 7
    }).setOrigin(0.5);
    this.feedbackText = this.add.text(420, 352, 'Tap keypad or type your answer', {
      fontFamily: 'Arial Black', fontSize: '19px', color: '#dcecff'
    }).setOrigin(0.5);

    this.createKeypad();
    this.installKeyboardInput();
    this.createRaceChrome();
    this.createTopControls();

    const onInput = (msg: InputResult) => this.handleInputResult(msg);
    const onConnection = (connected: boolean) => {
      if (!connected) {
        this.answerInput = '';
        this.answerText?.setText(' ');
        this.feedbackText?.setText('RECONNECTING — PLEASE WAIT…').setColor('#ffd84d');
        return;
      }
      if (this.phase === 'playing') {
        this.feedbackText?.setText('CONNECTED — READY!').setColor('#52e58a');
        net.send({ type: 'request_state' });
        this.time.delayedCall(650, () => {
          if (this.phase === 'playing') this.feedbackText?.setText('Tap keypad or type your answer').setColor('#dcecff');
        });
      }
    };
    net.on('input_result', onInput);
    net.on('connection', onConnection);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      net.off('input_result', onInput);
      net.off('connection', onConnection);
    });

    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  update(): void {
    const state = this.snapshot;
    if (!state) return;
    const now = net.now();

    if (state.phase === 'countdown' && state.roundStartAt && !this.isSpectating) {
      const remaining = Math.max(0, state.roundStartAt - now);
      const elapsed = Phaser.Math.Clamp(COUNTDOWN_DURATION_MS - remaining, 0, COUNTDOWN_DURATION_MS);
      this.renderCountdown(elapsed);
    } else {
      this.countdownLayer?.destroy(true);
      this.countdownLayer = undefined;
    }

    if (state.phase === 'playing' && state.roundEndAt && state.roundStartAt) {
      const remaining = Math.max(0, state.roundEndAt - now);
      const total = Math.max(1, state.roundEndAt - state.roundStartAt);
      const ratio = Phaser.Math.Clamp(remaining / total, 0, 1);
      this.timerBar?.setDisplaySize(this.timerBarMax * ratio, 14);
      this.timerBar?.setFillStyle(ratio < 0.2 ? COLORS.red : ratio < 0.45 ? COLORS.yellow : COLORS.green);
      const seconds = Math.ceil(remaining / 1000);
      this.timerText?.setText(`TIME ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
      this.updateRaceTime(remaining, total);
    } else {
      this.setFinalSprint(false);
    }
  }

  protected onState(state: RoomSnapshot): void {
    const previousPhase = this.phase;
    this.phase = state.phase;
    this.handlePhaseAudio(state, previousPhase);
    this.createTopControls();

    if (state.roundIndex !== this.lastRaceRoundIndex) {
      this.lastRaceRoundIndex = state.roundIndex;
      this.previousScores.clear();
      this.previousMyRank = null;
      this.previousVisibleOrder = '';
      this.lastKnownStreak = 0;
      this.clearRaceVisuals();
    }

    const me = state.players.find((p) => p.id === net.playerId);
    this.isSpectating = me?.waitingForNextRound === true;
    this.roundText?.setText(`ROUND ${state.roundIndex + 1}: ${state.operationName.toUpperCase()}`);
    fitText(this.roundText!, 560, 29, 20);
    this.scoreText?.setText(`SCORE ${me?.roundScore ?? 0}`);
    if (state.phase === 'countdown') {
      const duration = Math.max(0, state.settings.durationSeconds);
      this.timerText?.setText(`TIME ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}`);
      this.timerBar?.setDisplaySize(this.timerBarMax, 14).setFillStyle(COLORS.green);
    }

    if (this.isSpectating) {
      this.renderSpectatorMessage(state);
    } else {
      this.spectatorLayer?.destroy(true);
      this.spectatorLayer = undefined;
    }

    if (!this.isSpectating && state.question && state.question.id !== this.lastQuestionId) {
      this.lastQuestionId = state.question.id;
      this.questionText?.setText(state.question.text);
      fitText(this.questionText!, 690, 62, 38);
      this.answerInput = '';
      this.answerText?.setText(' ');
    }

    this.renderRace(state);
  }

  private installKeyboardInput(): void {
    const handler = (event: KeyboardEvent): void => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, [contenteditable="true"]')) return;

      let mappedKey: string | null = null;
      if (/^[0-9]$/.test(event.key)) {
        mappedKey = event.key;
      } else if (event.key === '-' || event.code === 'NumpadSubtract') {
        mappedKey = '−';
      } else if (event.key === 'Backspace') {
        mappedKey = '⌫';
      } else if (event.key === 'Delete' || event.key === 'Escape') {
        mappedKey = 'CLEAR ALL';
      }

      if (!mappedKey) return;
      event.preventDefault();
      event.stopPropagation();
      this.pressKey(mappedKey);
    };

    this.keyboardHandler = handler;
    window.addEventListener('keydown', handler, true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.keyboardHandler) {
        window.removeEventListener('keydown', this.keyboardHandler, true);
        this.keyboardHandler = undefined;
      }
    });
  }

  private createKeypad(): void {
    const keys = [
      ['7', '8', '9'],
      ['4', '5', '6'],
      ['1', '2', '3'],
      ['−', '0', '⌫']
    ];
    const columnX = [286, 420, 554];
    const rowY = [410, 466, 522, 578];

    keys.forEach((row, r) => row.forEach((key, c) => {
      const fill = key === '−' || key === '⌫' ? COLORS.purple : COLORS.blue;
      addButton(this, columnX[c], rowY[r], 116, 46, key,
        () => this.pressKey(key), fill, key === '⌫' ? 23 : 24);
    }));

    addButton(this, 420, 638, 384, 44, 'CLEAR ALL',
      () => this.pressKey('CLEAR ALL'), COLORS.red, 16);
  }

  private pressKey(key: string): void {
    if (this.phase !== 'playing' || this.isSpectating || this.hasBlockingOverlay()) return;
    if (!net.connected) {
      this.feedbackText?.setText('RECONNECTING — PLEASE WAIT…').setColor('#ffd84d');
      return;
    }
    this.playClickTone();

    if (key === 'CLEAR ALL') {
      this.answerInput = '';
      this.answerText?.setText(' ');
      this.feedbackText?.setText('Answer cleared').setColor('#dcecff');
      return;
    }

    if (key === '⌫') {
      this.answerInput = this.answerInput.slice(0, -1);
      this.answerText?.setText(this.displayInput());
      return;
    }

    if (key === '−') {
      if (this.answerInput.length > 0) {
        net.send({ type: 'attempt', input: `${this.answerInput}-`, questionId: this.lastQuestionId });
        return;
      }
      this.answerInput = '-';
      this.answerText?.setText('−');
      net.send({ type: 'attempt', input: this.answerInput, questionId: this.lastQuestionId });
      return;
    }

    if (this.answerInput.length >= 7) return;
    this.answerInput += key;
    this.answerText?.setText(this.displayInput());
    net.send({ type: 'attempt', input: this.answerInput, questionId: this.lastQuestionId });
  }

  private displayInput(): string {
    return this.answerInput ? this.answerInput.replace('-', '−') : ' ';
  }

  private handleInputResult(msg: InputResult): void {
    if (msg.status === 'prefix') {
      this.feedbackText?.setText('Keep going…').setColor('#dcecff');
      return;
    }

    if (msg.status === 'incorrect') {
      if (this.lastKnownStreak >= 3) {
        this.playSoundEffect('streakLost', {
          volume: 0.78,
          channel: 'answer',
          duckMusicMs: 1150,
          duckVolume: 0.16
        });
      } else {
        this.playWrongTone();
      }
      this.lastKnownStreak = 0;
      this.feedbackText?.setText('INCORRECT — STREAK RESET').setColor('#ff7180');
      this.tweens.add({
        targets: this.answerText,
        x: { from: 410, to: 430 },
        duration: 45,
        yoyo: true,
        repeat: 3,
        onComplete: () => this.answerText?.setX(420)
      });
      this.answerInput = '';
      this.answerText?.setText(' ');
      this.updateTurboMeter(msg.currentStreak);
      this.time.delayedCall(650, () => this.feedbackText?.setText('Tap keypad or type your answer').setColor('#dcecff'));
      return;
    }

    this.playAnswerSound(msg.currentStreak);
    this.lastKnownStreak = msg.currentStreak;
    const boostLabel = msg.currentStreak >= 8
      ? 'ON FIRE! +1'
      : msg.currentStreak >= 5
        ? 'TURBO! +1'
        : msg.currentStreak >= 3
          ? 'SPEED BOOST! +1'
          : 'CORRECT! +1';
    this.feedbackText?.setText(boostLabel).setColor('#52e58a');
    this.scoreText?.setText(`SCORE ${msg.roundScore}`);
    this.answerInput = '';
    this.answerText?.setText(' ');
    this.updateTurboMeter(msg.currentStreak);

    if (msg.question) {
      this.lastQuestionId = msg.question.id;
      this.questionText?.setText(msg.question.text);
      fitText(this.questionText!, 690, 62, 38);
    }

    this.time.delayedCall(250, () => this.feedbackText?.setText('Tap keypad or type your answer').setColor('#dcecff'));
  }

  private handlePhaseAudio(state: RoomSnapshot, previousPhase: string): void {
    if (state.phase === 'countdown' && this.lastCountdownSoundRound !== state.roundIndex) {
      this.lastCountdownSoundRound = state.roundIndex;
      const remaining = state.roundStartAt ? Math.max(0, state.roundStartAt - net.now()) : COUNTDOWN_DURATION_MS;
      const elapsed = Phaser.Math.Clamp(COUNTDOWN_DURATION_MS - remaining, 0, COUNTDOWN_AUDIO_LENGTH_MS);
      if (elapsed < COUNTDOWN_AUDIO_LENGTH_MS - 80) {
        this.playSoundEffect('raceCountdown', {
          volume: 0.78,
          channel: 'round-cue',
          seekSeconds: elapsed / 1000,
          duckMusicMs: Math.max(500, COUNTDOWN_AUDIO_LENGTH_MS - elapsed),
          duckVolume: 0.15
        });
      }
    }

    if (previousPhase === 'countdown' && state.phase === 'playing' && this.lastRaceStartSoundRound !== state.roundIndex) {
      this.lastRaceStartSoundRound = state.roundIndex;
      this.playSoundEffect('raceStart', {
        volume: 0.86,
        channel: 'round-cue',
        duckMusicMs: 1100,
        duckVolume: 0.14
      });
    }
  }

  private playAnswerSound(streak: number): void {
    if (streak === 8) {
      this.playSoundEffect('onFire', {
        volume: 0.9,
        channel: 'answer',
        duckMusicMs: 2050,
        duckVolume: 0.13,
        exclusive: true
      });
      return;
    }
    if (streak === 5) {
      this.playSoundEffect('turbo', {
        volume: 0.84,
        channel: 'answer',
        duckMusicMs: 1050,
        duckVolume: 0.15
      });
      return;
    }
    if (streak === 3) {
      this.playSoundEffect('speedBoost', {
        volume: 0.8,
        channel: 'answer',
        duckMusicMs: 600,
        duckVolume: 0.17
      });
      return;
    }
    this.playSoundEffect('correct', {
      volume: 0.74,
      channel: 'answer',
      duckMusicMs: 380,
      duckVolume: 0.20
    });
  }

  private createRaceChrome(): void {
    this.add.text(1030, 136, 'NEON CLASS RACE', {
      fontFamily: 'Arial Black', fontSize: '23px', color: '#ffffff',
      stroke: '#071943', strokeThickness: 5
    }).setOrigin(0.5);
    this.add.text(1030, 163, 'Answer • accelerate • overtake', {
      fontFamily: 'Arial Black', fontSize: '13px', color: '#7eeaff'
    }).setOrigin(0.5);

    this.add.rectangle(898, 205, 128, 58, 0x102f72, 0.98)
      .setStrokeStyle(2, COLORS.cyan, 0.82);
    this.add.text(898, 190, 'POSITION', {
      fontFamily: 'Arial Black', fontSize: '11px', color: '#9fc4ff'
    }).setOrigin(0.5);
    this.positionText = this.add.text(898, 215, '--', {
      fontFamily: 'Arial Black', fontSize: '24px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 4
    }).setOrigin(0.5);

    this.add.rectangle(1098, 205, 252, 58, 0x102f72, 0.98)
      .setStrokeStyle(2, COLORS.purple, 0.9);
    this.add.text(988, 189, 'TURBO', {
      fontFamily: 'Arial Black', fontSize: '11px', color: '#c7b8ff'
    }).setOrigin(0, 0.5);
    this.turboStatusText = this.add.text(1088, 189, 'BUILDING', {
      fontFamily: 'Arial Black', fontSize: '11px', color: '#ffffff'
    }).setOrigin(0.5);
    this.streakText = this.add.text(1208, 189, '×0', {
      fontFamily: 'Arial Black', fontSize: '16px', color: '#ffd84d'
    }).setOrigin(1, 0.5);

    this.turboSegments = [];
    for (let i = 0; i < 8; i += 1) {
      const segment = this.add.rectangle(989 + i * 27, 217, 21, 12, 0x203a70, 0.9)
        .setStrokeStyle(1, 0xffffff, 0.28);
      this.turboSegments.push(segment);
    }

    this.eventBannerBg = this.add.rectangle(1030, 252, 370, 26, 0x164bb8, 0.96)
      .setStrokeStyle(2, COLORS.white, 0.78);
    this.eventBannerText = this.add.text(1030, 252, 'RACE READY', {
      fontFamily: 'Arial Black', fontSize: '14px', color: '#ffffff',
      stroke: '#071943', strokeThickness: 3
    }).setOrigin(0.5);
    this.eventBanner = this.add.container(0, 0, [this.eventBannerBg, this.eventBannerText]).setDepth(40);

    const finishChildren: Phaser.GameObjects.GameObject[] = [];
    for (let row = 0; row < 38; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        finishChildren.push(this.add.rectangle(
          1204 + col * 6,
          277 + row * 8,
          6,
          8,
          (row + col) % 2 === 0 ? 0xffffff : 0x071943,
          0.95
        ).setOrigin(0));
      }
    }
    this.finishLine = this.add.container(0, 0, finishChildren).setVisible(false);

    this.add.rectangle(1030, 610, 370, 60, 0x0a1d50, 0.98)
      .setStrokeStyle(2, COLORS.yellow, 0.72);
    this.add.text(862, 593, 'NEXT RIVAL', {
      fontFamily: 'Arial Black', fontSize: '10px', color: '#ffd84d'
    });
    this.rivalNameText = this.add.text(862, 613, 'Finding rival…', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#ffffff'
    });
    this.rivalGapText = this.add.text(1210, 617, '', {
      fontFamily: 'Arial Black', fontSize: '12px', color: '#7eeaff', align: 'right',
      wordWrap: { width: 150 }
    }).setOrigin(1, 0.5);

    this.checkpointText = this.add.text(1030, 665, 'CHECKPOINT 1 / 3', {
      fontFamily: 'Arial Black', fontSize: '13px', color: '#9fc4ff',
      stroke: '#071943', strokeThickness: 3
    }).setOrigin(0.5);
  }

  private renderRace(state: RoomSnapshot): void {
    const ranked = state.players
      .filter((p) => !p.waitingForNextRound)
      .sort(compareRoundPlayers);
    const myIndex = ranked.findIndex((p) => p.id === net.playerId);
    const start = myIndex >= 0
      ? Math.max(0, Math.min(Math.max(0, ranked.length - 5), myIndex - 2))
      : 0;
    const visible = ranked.slice(start, start + 5);
    const visibleIds = new Set(visible.map((p) => p.id));

    for (const [id, visual] of this.raceVisuals) {
      if (!visibleIds.has(id)) {
        visual.container.destroy(true);
        this.raceVisuals.delete(id);
      }
    }

    const scores = visible.map((p) => p.roundScore);
    const minScore = scores.length > 0 ? Math.min(...scores) : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;

    visible.forEach((player, index) => {
      const rank = start + index + 1;
      const targetY = 306 + index * 56;
      const targetX = this.calculateRacerX(player.roundScore, minScore, maxScore);
      let visual = this.raceVisuals.get(player.id);
      if (!visual) {
        visual = this.createRaceVisual(player, rank, targetY, targetX);
        this.raceVisuals.set(player.id, visual);
      }
      this.updateRaceVisual(visual, player, rank, targetY, targetX);

      const previous = this.previousScores.get(player.id);
      if (previous !== undefined && player.roundScore > previous) {
        this.emitBoost(visual, player.id === net.playerId);
      }
      this.previousScores.set(player.id, player.roundScore);
    });

    const me = myIndex >= 0 ? ranked[myIndex] : undefined;
    this.positionText?.setText(myIndex >= 0 ? this.ordinal(myIndex + 1).toUpperCase() : 'WATCH');
    this.updateTurboMeter(me?.currentStreak ?? 0);
    this.updateRivalCard(ranked, myIndex);

    const currentRank = myIndex >= 0 ? myIndex + 1 : null;
    const myRankChanged = currentRank !== null
      && this.previousMyRank !== null
      && this.previousMyRank !== currentRank;

    if (myRankChanged) {
      if (currentRank! < this.previousMyRank!) {
        this.showRaceEvent(
          `OVERTAKE!  ${this.ordinal(this.previousMyRank!)} → ${this.ordinal(currentRank!)}`,
          COLORS.green,
          'overtake'
        );
      } else {
        this.showRaceEvent('RIVAL PASSED — CHARGE THE TURBO!', COLORS.orange, 'rivalPass');
      }
    }

    const visibleOrder = visible.map((player) => player.id).join('|');
    const now = this.time.now;
    if (!myRankChanged
      && this.previousVisibleOrder
      && visibleOrder !== this.previousVisibleOrder
      && now - this.lastPositionChangeSoundAt >= 1800) {
      this.lastPositionChangeSoundAt = now;
      this.playSoundEffect('carChangesPosition', {
        volume: 0.42,
        channel: 'field-movement',
        duckMusicMs: 900,
        duckVolume: 0.20
      });
    }
    this.previousVisibleOrder = visibleOrder;
    this.previousMyRank = currentRank;
  }

  private createRaceVisual(
    player: PlayerSummary,
    rank: number,
    y: number,
    racerX: number
  ): RaceVisual {
    const mine = player.id === net.playerId;
    const color = PLAYER_COLORS[player.colorIndex % PLAYER_COLORS.length];
    const row = this.add.rectangle(0, 0, 370, 52, mine ? color : 0x15346f, mine ? 0.9 : 0.78)
      .setStrokeStyle(mine ? 3 : 2, mine ? COLORS.yellow : 0x5f8de5, 0.95);

    const rankCircle = this.add.circle(-160, 0, 17, mine ? 0xffd84d : 0x071943, 0.98)
      .setStrokeStyle(2, 0xffffff, 0.82);
    const rankText = this.add.text(-160, 0, String(rank), {
      fontFamily: 'Arial Black', fontSize: '15px', color: mine ? '#071943' : '#ffffff'
    }).setOrigin(0.5);
    const nameText = this.add.text(-132, -15, player.name, {
      fontFamily: 'Arial Black', fontSize: mine ? '15px' : '14px',
      color: mine ? '#071943' : '#ffffff'
    }).setOrigin(0, 0.5);
    fitText(nameText, 165, mine ? 15 : 14, 10);
    const scoreText = this.add.text(164, -15, `${player.roundScore}`, {
      fontFamily: 'Arial Black', fontSize: '18px', color: mine ? '#071943' : '#ffd84d'
    }).setOrigin(1, 0.5);
    const botBadge = this.add.text(95, -15, 'BOT', {
      fontFamily: 'Arial Black', fontSize: '8px', color: '#071943',
      backgroundColor: '#ffd84d', padding: { x: 4, y: 2 }
    }).setOrigin(0, 0.5).setVisible(player.isBot);

    const trackSegments: Phaser.GameObjects.Rectangle[] = [];
    for (let i = 0; i < 12; i += 1) {
      trackSegments.push(this.add.rectangle(-112 + i * 23, 13, 13, 3, 0xffffff, i % 2 === 0 ? 0.42 : 0.2));
    }

    // Direction chevrons sit ahead of the car and point right. They are kept
    // separate from the sprite so they remain crisp at the small race-panel size.
    const directionArrow = this.add.triangle(66, 4, 0, -10, 0, 10, 25, 0, 0xffb31a, 1);
    const directionArrowCore = this.add.triangle(57, 4, 0, -6, 0, 6, 15, 0, 0xffffff, 0.92);
    const shadow = this.add.ellipse(3, 17, 94, 12, 0x000000, 0.22);
    const carImage = this.add.image(3, 4, 'f1CarsSheet', this.getCarFrame(player))
      .setOrigin(0.5)
      .setScale(0.36)
      .setFlipX(true);
    const racer = this.add.container(racerX, 12, [shadow, carImage, directionArrow, directionArrowCore]);
    const flame = directionArrow;

    const container = this.add.container(1030, y, [
      row,
      ...trackSegments,
      rankCircle,
      rankText,
      nameText,
      scoreText,
      botBadge,
      racer
    ]).setDepth(mine ? 20 : 10);

    return {
      playerId: player.id,
      container,
      row,
      rankCircle,
      rankText,
      nameText,
      scoreText,
      botBadge,
      racer,
      flame,
      carImage,
      color
    };
  }

  private updateRaceVisual(
    visual: RaceVisual,
    player: PlayerSummary,
    rank: number,
    targetY: number,
    targetX: number
  ): void {
    const mine = player.id === net.playerId;
    visual.rankText.setText(String(rank));
    visual.nameText.setText(player.name);
    fitText(visual.nameText, 165, mine ? 15 : 14, 10);
    visual.scoreText.setText(String(player.roundScore));
    visual.botBadge.setVisible(player.isBot);
    visual.row.setFillStyle(mine ? visual.color : 0x15346f, mine ? 0.9 : 0.78);
    visual.row.setStrokeStyle(mine ? 3 : 2, mine ? COLORS.yellow : 0x5f8de5, 0.95);
    visual.rankCircle.setFillStyle(mine ? 0xffd84d : 0x071943, 0.98);
    visual.rankText.setColor(mine ? '#071943' : '#ffffff');
    visual.nameText.setColor(mine ? '#071943' : '#ffffff');
    visual.scoreText.setColor(mine ? '#071943' : '#ffd84d');
    visual.container.setDepth(mine ? 20 : 10);

    this.tweens.add({
      targets: visual.container,
      y: targetY,
      duration: 360,
      ease: 'Cubic.Out'
    });
    this.tweens.add({
      targets: visual.racer,
      x: targetX,
      duration: 430,
      ease: 'Back.Out'
    });
  }

  private calculateRacerX(score: number, minScore: number, maxScore: number): number {
    if (maxScore === minScore) return -12;
    const range = Math.max(4, maxScore - minScore);
    return Phaser.Math.Clamp(-72 + ((score - minScore) / range) * 144, -72, 72);
  }

  private getCarFrame(player: PlayerSummary): number {
    const seed = `${player.id}:${player.colorIndex}:${player.isBot ? 'b' : 'p'}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = ((hash * 31) + seed.charCodeAt(i)) | 0;
    return Math.abs(hash) % 12;
  }

  private emitBoost(visual: RaceVisual, isMine: boolean): void {
    visual.flame.setScale(isMine ? 1.7 : 1.35);
    this.tweens.add({
      targets: visual.racer,
      scaleX: isMine ? 1.18 : 1.08,
      scaleY: isMine ? 1.18 : 1.08,
      duration: 110,
      yoyo: true,
      ease: 'Sine.Out',
      onComplete: () => visual.flame.setScale(1)
    });

    const globalX = visual.container.x + visual.racer.x + 66;
    const globalY = visual.container.y + 16;
    for (let i = 0; i < (isMine ? 7 : 4); i += 1) {
      const spark = this.add.circle(
        globalX - Phaser.Math.Between(0, 18),
        globalY + Phaser.Math.Between(-8, 8),
        Phaser.Math.Between(2, 4),
        i % 2 === 0 ? COLORS.yellow : visual.color,
        0.95
      ).setDepth(25);
      this.tweens.add({
        targets: spark,
        x: spark.x + Phaser.Math.Between(28, 55),
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(260, 430),
        onComplete: () => spark.destroy()
      });
    }
  }

  private updateTurboMeter(streak: number): void {
    const filled = Math.min(8, Math.max(0, streak));
    const color = streak >= 8
      ? COLORS.pink
      : streak >= 5
        ? COLORS.orange
        : streak >= 3
          ? COLORS.yellow
          : COLORS.cyan;
    this.turboSegments.forEach((segment, index) => {
      segment.setFillStyle(index < filled ? color : 0x203a70, index < filled ? 1 : 0.9);
    });
    this.streakText?.setText(`×${streak}`);
    const status = streak >= 8
      ? 'ON FIRE'
      : streak >= 5
        ? 'TURBO'
        : streak >= 3
          ? 'BOOST'
          : streak >= 1
            ? 'BUILDING'
            : 'READY';
    this.turboStatusText?.setText(status).setColor(streak >= 5 ? '#ffd84d' : '#ffffff');
  }

  private updateRivalCard(ranked: PlayerSummary[], myIndex: number): void {
    if (myIndex < 0) {
      const leader = ranked[0];
      this.rivalNameText?.setText(leader ? `Watching ${leader.name}` : 'Waiting for racers…');
      this.rivalGapText?.setText(leader ? `${leader.roundScore} correct` : '');
      return;
    }

    const me = ranked[myIndex];
    if (myIndex === 0) {
      const chaser = ranked[1];
      this.rivalNameText?.setText('YOU ARE LEADING!');
      this.rivalGapText?.setText(chaser
        ? `${Math.max(0, me.roundScore - chaser.roundScore)} answer${Math.abs(me.roundScore - chaser.roundScore) === 1 ? '' : 's'} clear`
        : 'Hold the line');
      return;
    }

    const rival = ranked[myIndex - 1];
    const answersNeeded = Math.max(1, rival.roundScore - me.roundScore + 1);
    this.rivalNameText?.setText(rival.name);
    fitText(this.rivalNameText!, 200, 17, 11);
    this.rivalGapText?.setText(`${answersNeeded} answer${answersNeeded === 1 ? '' : 's'} to pass`);
  }

  private updateRaceTime(remaining: number, total: number): void {
    const elapsedRatio = Phaser.Math.Clamp(1 - remaining / total, 0, 1);
    const finalSprint = remaining <= 10_000 && remaining > 0;
    this.setFinalSprint(finalSprint);

    if (finalSprint) {
      this.checkpointText?.setText('FINAL SPRINT • FINISH LINE AHEAD').setColor('#ffd84d');
    } else if (elapsedRatio < 1 / 3) {
      this.checkpointText?.setText('CHECKPOINT 1 / 3').setColor('#9fc4ff');
    } else if (elapsedRatio < 2 / 3) {
      this.checkpointText?.setText('CHECKPOINT 2 / 3').setColor('#7eeaff');
    } else {
      this.checkpointText?.setText('CHECKPOINT 3 / 3 • FINAL LEG').setColor('#ff9cdd');
    }
  }

  private setFinalSprint(active: boolean): void {
    if (this.finalSprintActive === active) return;
    this.finalSprintActive = active;
    this.finishLine?.setVisible(active);
    if (active) {
      this.playSoundEffect('finalSprint', {
        volume: 0.82,
        channel: 'race-moment',
        duckMusicMs: 2100,
        duckVolume: 0.14
      });
    }
    if (!this.raceEventActive && this.eventBannerBg && this.eventBannerText) {
      this.eventBannerBg.setFillStyle(active ? COLORS.orange : 0x164bb8, 0.96);
      this.eventBannerText.setText(active ? 'FINAL 10 — SPRINT FOR THE LINE!' : 'RACE IN PROGRESS');
    }
    if (active && this.eventBanner) {
      this.tweens.add({
        targets: this.eventBanner,
        scaleX: 1.025,
        scaleY: 1.04,
        duration: 420,
        yoyo: true,
        repeat: -1
      });
    } else if (this.eventBanner) {
      this.tweens.killTweensOf(this.eventBanner);
      this.eventBanner.setScale(1);
    }
  }

  private showRaceEvent(
    message: string,
    color: number,
    soundKey?: 'overtake' | 'rivalPass'
  ): void {
    if (!this.eventBannerBg || !this.eventBannerText) return;
    if (soundKey) {
      this.playSoundEffect(soundKey, {
        volume: soundKey === 'overtake' ? 0.82 : 0.76,
        channel: 'race-event',
        delayMs: 180,
        duckMusicMs: 1050,
        duckVolume: 0.15
      });
    }
    this.raceEventTimer?.remove(false);
    this.raceEventActive = true;
    this.eventBannerBg.setFillStyle(color, 0.98);
    this.eventBannerText.setText(message);
    this.eventBanner?.setScale(1);
    this.tweens.add({ targets: this.eventBanner, scaleX: 1.025, scaleY: 1.06, duration: 130, yoyo: true });
    this.raceEventTimer = this.time.delayedCall(1200, () => {
      this.raceEventActive = false;
      this.eventBannerBg?.setFillStyle(this.finalSprintActive ? COLORS.orange : 0x164bb8, 0.96);
      this.eventBannerText?.setText(this.finalSprintActive ? 'FINAL 10 — SPRINT FOR THE LINE!' : 'RACE IN PROGRESS');
    });
  }

  private clearRaceVisuals(): void {
    for (const visual of this.raceVisuals.values()) visual.container.destroy(true);
    this.raceVisuals.clear();
  }

  private ordinal(value: number): string {
    const n = value % 100;
    const suffix = n >= 11 && n <= 13
      ? 'th'
      : value % 10 === 1
        ? 'st'
        : value % 10 === 2
          ? 'nd'
          : value % 10 === 3
            ? 'rd'
            : 'th';
    return `${value}${suffix}`;
  }

  private renderCountdown(elapsedMs: number): void {
    const display = elapsedMs < COUNTDOWN_STEP_MS
      ? '3'
      : elapsedMs < COUNTDOWN_STEP_MS * 2
        ? '2'
        : elapsedMs < COUNTDOWN_STEP_MS * 3
          ? '1'
          : 'GO!';
    if (!this.countdownLayer) {
      const blocker = this.add.rectangle(640, 360, 1280, 720, 0x020814, 0.76);
      const circle = this.add.circle(640, 360, 130, 0x144fc4, 0.96)
        .setStrokeStyle(8, 0xffd84d, 1);
      const text = this.add.text(640, 360, display, {
        fontFamily: 'Arial Black', fontSize: '110px', color: '#ffffff',
        stroke: '#071943', strokeThickness: 12
      }).setOrigin(0.5);
      const caption = this.add.text(640, 548, `Get ready for ${this.snapshot?.operationName ?? ''}!`, {
        fontFamily: 'Arial Black', fontSize: '28px', color: '#ffd84d'
      }).setOrigin(0.5);
      this.countdownLayer = this.add.container(0, 0, [blocker, circle, text, caption]).setDepth(1500);
      this.countdownLayer.setData('text', text);
    } else {
      (this.countdownLayer.getData('text') as Phaser.GameObjects.Text).setText(display);
    }
  }

  private renderSpectatorMessage(state: RoomSnapshot): void {
    this.spectatorLayer?.destroy(true);
    const nextRound = state.roundIndex < 3 ? `Round ${state.roundIndex + 2}` : 'the next game';
    const blocker = this.add.rectangle(420, 430, 700, 476, 0x06133d, 0.95)
      .setStrokeStyle(4, COLORS.cyan, 0.9);
    const icon = this.add.text(420, 295, '👀', { fontSize: '62px' }).setOrigin(0.5);
    const title = this.add.text(420, 354, 'JOINED MID-ROUND', {
      fontFamily: 'Arial Black', fontSize: '31px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 7
    }).setOrigin(0.5);
    const message = this.add.text(420, 420,
      `You are spectating the current round.\nYou will begin playing from ${nextRound}.`, {
        fontFamily: 'Arial Black', fontSize: '20px', color: '#ffffff',
        align: 'center', lineSpacing: 10, wordWrap: { width: 590 }
      }).setOrigin(0.5);
    const hint = this.add.text(420, 515, 'Watch the live neon race while you wait!', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#7eeaff'
    }).setOrigin(0.5);
    this.spectatorLayer = this.add.container(0, 0, [blocker, icon, title, message, hint]).setDepth(500);
  }
}
