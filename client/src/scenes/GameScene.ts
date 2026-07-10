import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { RoomSnapshot } from '../types';
import { addButton, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';

export class GameScene extends BaseScene {
  private questionText?: Phaser.GameObjects.Text;
  private answerText?: Phaser.GameObjects.Text;
  private feedbackText?: Phaser.GameObjects.Text;
  private timerText?: Phaser.GameObjects.Text;
  private timerBar?: Phaser.GameObjects.Rectangle;
  private timerBarMax = 580;
  private scoreText?: Phaser.GameObjects.Text;
  private roundText?: Phaser.GameObjects.Text;
  private trackerLayer?: Phaser.GameObjects.Container;
  private countdownLayer?: Phaser.GameObjects.Container;
  private spectatorLayer?: Phaser.GameObjects.Container;
  private answerInput = '';
  private lastQuestionId = '';
  private phase = '';
  private isSpectating = false;

  constructor() { super('GameScene'); }

  create(): void {
    this.drawArcadeBackground();

    addPanel(this, 420, 392, 780, 604, 0.88);
    addPanel(this, 1030, 405, 420, 570, 0.92);

    this.roundText = this.add.text(42, 32, 'ROUND', {
      fontFamily: 'Arial Black', fontSize: '29px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 7
    });
    this.scoreText = this.add.text(796, 58, 'SCORE 0', {
      fontFamily: 'Arial Black', fontSize: '27px', color: '#ffffff'
    }).setOrigin(1, 0.5);
    this.createRoomCodeBadge(830, 22, 140);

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
    this.feedbackText = this.add.text(420, 352, 'Enter your answer', {
      fontFamily: 'Arial Black', fontSize: '19px', color: '#dcecff'
    }).setOrigin(0.5);

    this.createKeypad();

    this.add.text(1030, 142, 'LIVE CLASS RACE', {
      fontFamily: 'Arial Black', fontSize: '24px', color: '#ffffff'
    }).setOrigin(0.5);
    this.add.text(1030, 174, 'Your nearby positions update live', {
      fontFamily: 'Arial', fontSize: '15px', color: '#94b9f5'
    }).setOrigin(0.5);

    this.createTopControls();

    const onInput = (msg: {
      status: 'prefix' | 'correct' | 'incorrect';
      input: string;
      roundScore: number;
      totalScore: number;
      question?: { id: string; text: string; answerLength: number };
    }) => this.handleInputResult(msg);
    net.on('input_result', onInput);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => net.off('input_result', onInput));

    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  update(): void {
    const state = this.snapshot;
    if (!state) return;
    const now = net.now();

    if (state.phase === 'countdown' && state.roundStartAt && !this.isSpectating) {
      const seconds = Math.min(3, Math.max(0, Math.ceil((state.roundStartAt - now) / 1000)));
      this.renderCountdown(seconds);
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
    }
  }

  protected onState(state: RoomSnapshot): void {
    this.phase = state.phase;
    this.createTopControls();

    const me = state.players.find((p) => p.id === net.playerId);
    this.isSpectating = me?.waitingForNextRound === true;
    this.roundText?.setText(`ROUND ${state.roundIndex + 1}: ${state.operationName.toUpperCase()}`);
    fitText(this.roundText!, 610, 29, 20);
    this.scoreText?.setText(`SCORE ${me?.roundScore ?? 0}`);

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

    this.renderTracker(state);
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
    if (this.phase !== 'playing' || this.isSpectating) return;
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
        // Send the deliberately malformed order to the server. It returns the
        // same incorrect feedback used for any other wrong answer and clears it.
        net.send({ type: 'attempt', input: `${this.answerInput}-` });
        return;
      }
      this.answerInput = '-';
      this.answerText?.setText('−');
      net.send({ type: 'attempt', input: this.answerInput });
      return;
    }

    if (this.answerInput.length >= 7) return;
    this.answerInput += key;
    this.answerText?.setText(this.displayInput());
    net.send({ type: 'attempt', input: this.answerInput });
  }

  private displayInput(): string {
    return this.answerInput ? this.answerInput.replace('-', '−') : ' ';
  }

  private handleInputResult(msg: {
    status: 'prefix' | 'correct' | 'incorrect';
    input: string;
    roundScore: number;
    totalScore: number;
    question?: { id: string; text: string; answerLength: number };
  }): void {
    if (msg.status === 'prefix') {
      this.feedbackText?.setText('Keep going…').setColor('#dcecff');
      return;
    }

    if (msg.status === 'incorrect') {
      this.playWrongTone();
      this.feedbackText?.setText('INCORRECT — TRY AGAIN').setColor('#ff7180');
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
      this.time.delayedCall(650, () => this.feedbackText?.setText('Enter your answer').setColor('#dcecff'));
      return;
    }

    this.playCorrectTone();
    this.feedbackText?.setText('CORRECT! +1').setColor('#52e58a');
    this.scoreText?.setText(`SCORE ${msg.roundScore}`);
    this.answerInput = '';
    this.answerText?.setText(' ');

    if (msg.question) {
      this.lastQuestionId = msg.question.id;
      this.questionText?.setText(msg.question.text);
      fitText(this.questionText!, 690, 62, 38);
    }

    this.time.delayedCall(250, () => this.feedbackText?.setText('Enter your answer').setColor('#dcecff'));
  }

  private renderCountdown(seconds: number): void {
    const display = seconds <= 0 ? 'GO!' : String(seconds);
    if (!this.countdownLayer) {
      const blocker = this.add.rectangle(640, 360, 1280, 720, 0x020814, 0.76);
      const circle = this.add.circle(640, 360, 130, 0x144fc4, 0.96)
        .setStrokeStyle(8, 0xffd84d, 1);
      const text = this.add.text(640, 360, display, {
        fontFamily: 'Arial Black', fontSize: '110px', color: '#ffffff',
        stroke: '#071943', strokeThickness: 12
      }).setOrigin(0.5);
      const caption = this.add.text(640, 505, `Get ready for ${this.snapshot?.operationName ?? ''}!`, {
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
    const hint = this.add.text(420, 515, 'Watch the live class race while you wait!', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#7eeaff'
    }).setOrigin(0.5);
    this.spectatorLayer = this.add.container(0, 0, [blocker, icon, title, message, hint]).setDepth(500);
  }

  private renderTracker(state: RoomSnapshot): void {
    this.trackerLayer?.destroy(true);
    const ranked = state.players
      .filter((p) => !p.waitingForNextRound)
      .sort((a, b) => b.roundScore - a.roundScore || b.totalScore - a.totalScore || a.name.localeCompare(b.name));
    const myIndex = ranked.findIndex((p) => p.id === net.playerId);
    const start = myIndex >= 0
      ? Math.max(0, Math.min(Math.max(0, ranked.length - 5), myIndex - 2))
      : 0;
    const visible = ranked.slice(start, start + 5);
    const children: Phaser.GameObjects.GameObject[] = [];

    const trackerSummary = myIndex >= 0
      ? `${myIndex} ahead • ${Math.max(0, ranked.length - myIndex - 1)} behind`
      : `Spectating • ${ranked.length} active racer${ranked.length === 1 ? '' : 's'}`;
    children.push(this.add.text(1030, 205, trackerSummary, {
      fontFamily: 'Arial Black', fontSize: '16px', color: '#ffd84d'
    }).setOrigin(0.5));

    visible.forEach((p, i) => {
      const rank = start + i + 1;
      const y = 252 + i * 78;
      const mine = p.id === net.playerId;
      const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];

      const row = this.add.rectangle(1030, y, 360, 62, mine ? color : 0x173671, mine ? 0.96 : 0.82)
        .setStrokeStyle(mine ? 4 : 2, mine ? 0xffd84d : 0x5f8de5, 1);
      const avatar = this.add.circle(876, y, 20, color).setStrokeStyle(2, 0xffffff, 0.9);
      const initial = this.add.text(876, y, p.name.charAt(0).toUpperCase(), {
        fontFamily: 'Arial Black', fontSize: '18px', color: '#071943'
      }).setOrigin(0.5);
      const name = this.add.text(906, y - 9, `${rank}. ${p.name}`, {
        fontFamily: 'Arial Black', fontSize: mine ? '18px' : '16px',
        color: mine ? '#071943' : '#ffffff'
      }).setOrigin(0, 0.5);
      fitText(name, 205, mine ? 18 : 16, 11);
      const score = this.add.text(1198, y + 12, `${p.roundScore}`, {
        fontFamily: 'Arial Black', fontSize: '24px', color: mine ? '#071943' : '#ffd84d'
      }).setOrigin(1, 0.5);

      children.push(row, avatar, initial, name, score);
    });

    this.trackerLayer = this.add.container(0, 0, children);
  }
}
