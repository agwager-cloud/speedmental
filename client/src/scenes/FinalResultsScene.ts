import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { PlayerSummary, RoomSnapshot } from '../types';
import { addButton, addGlowTitle, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';
import { accuracyPercent, compareFinalPlayers } from '../utils/ranking';

const AWARD_SPIN_DURATION_MS = 5_400;
const AWARD_CELEBRATION_DURATION_MS = 2_800;

export class FinalResultsScene extends BaseScene {
  private content?: Phaser.GameObjects.Container;
  private showAll = false;
  private podiumAudioPlayed = false;
  private latestState?: RoomSnapshot;
  private awardOverlay?: Phaser.GameObjects.Container;
  private awardTitleText?: Phaser.GameObjects.Text;
  private awardNameText?: Phaser.GameObjects.Text;
  private awardLeftText?: Phaser.GameObjects.Text;
  private awardRightText?: Phaser.GameObjects.Text;
  private awardStatusText?: Phaser.GameObjects.Text;
  private awardCard?: Phaser.GameObjects.Rectangle;
  private awardConfetti?: Phaser.GameObjects.Container;
  private awardCandidates: PlayerSummary[] = [];
  private awardWinner?: PlayerSummary;
  private awardWinnerId = '';
  private lastSpinPlayerId = '';
  private awardCelebrationStarted = false;
  private awardSequenceComplete = false;
  private awardBadgeRendered = false;
  constructor() { super('FinalResultsScene'); }

  create(): void {
    // Reset scene-local presentation state when a new game reaches the final
    // results after Play Again.
    this.podiumAudioPlayed = false;
    this.showAll = false;
    this.latestState = undefined;
    this.awardWinnerId = '';
    this.awardCandidates = [];
    this.awardWinner = undefined;
    this.lastSpinPlayerId = '';
    this.awardCelebrationStarted = false;
    this.awardSequenceComplete = false;
    this.awardBadgeRendered = false;
    this.awardOverlay?.destroy(true);
    this.awardOverlay = undefined;
    this.awardConfetti?.destroy(true);
    this.awardConfetti = undefined;
    this.drawArcadeBackground();

    // Left aligned within the clear space before the fixed host controls.
    addGlowTitle(this, 'SPEED MENTAL CHAMPIONS', 340, 42, 31);
    this.createRoomCodeBadge(690, 38, 200);
    this.createTopControls();
    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  protected onState(state: RoomSnapshot): void {
    this.latestState = state;
    this.createTopControls();
    if (!this.podiumAudioPlayed) {
      this.podiumAudioPlayed = true;
      this.playSoundEffect('podium', {
        volume: 0.88,
        channel: 'final-results',
        duckMusicMs: 1850,
        duckVolume: 0.13
      });
    }
    this.prepareParticipationAward(state);
    this.render(state);
  }

  update(): void {
    const state = this.latestState;
    const startAt = state?.participationAwardSpinStartAt;
    if (!state || !startAt || !this.awardWinner || this.awardCandidates.length === 0 || this.awardSequenceComplete) return;

    const elapsed = net.now() - startAt;
    if (elapsed < 0) return;

    if (elapsed < AWARD_SPIN_DURATION_MS) {
      this.ensureAwardOverlay();
      this.renderAwardSpin(elapsed);
      return;
    }

    if (!this.awardCelebrationStarted) {
      this.awardCelebrationStarted = true;
      this.ensureAwardOverlay();
      this.showAwardCelebration();
      if (!this.awardBadgeRendered) {
        this.awardBadgeRendered = true;
        this.render(state);
      }
    }

    if (elapsed >= AWARD_SPIN_DURATION_MS + AWARD_CELEBRATION_DURATION_MS) {
      this.awardSequenceComplete = true;
      this.awardOverlay?.destroy(true);
      this.awardOverlay = undefined;
      this.awardConfetti?.destroy(true);
      this.awardConfetti = undefined;
    }
  }

  private prepareParticipationAward(state: RoomSnapshot): void {
    const winnerId = state.participationAwardWinnerId ?? '';
    if (!winnerId || !state.participationAwardSpinStartAt) return;
    if (winnerId === this.awardWinnerId) return;

    const ranked = state.players
      .filter((player) => !player.waitingForNextRound)
      .sort(compareFinalPlayers);
    const candidates = ranked.slice(0, 10).filter((player) => !player.isBot);
    const winner = ranked.find((player) => player.id === winnerId);
    if (!winner || candidates.length === 0) return;

    this.awardWinnerId = winnerId;
    this.awardCandidates = candidates;
    this.awardWinner = winner;
    this.lastSpinPlayerId = '';
    const elapsed = net.now() - state.participationAwardSpinStartAt;
    this.awardCelebrationStarted = elapsed >= AWARD_SPIN_DURATION_MS;
    this.awardSequenceComplete = elapsed >= AWARD_SPIN_DURATION_MS + AWARD_CELEBRATION_DURATION_MS;
    this.awardBadgeRendered = elapsed >= AWARD_SPIN_DURATION_MS;
  }

  private ensureAwardOverlay(): void {
    if (this.awardOverlay) return;

    const blocker = this.add.rectangle(640, 360, 1280, 720, 0x020817, 0.86).setInteractive();
    const shadow = this.add.rectangle(640, 370, 830, 455, 0x000000, 0.38);
    const panel = this.add.rectangle(640, 352, 830, 455, 0x0b225c, 0.99)
      .setStrokeStyle(5, COLORS.cyan, 0.95);
    this.awardTitleText = this.add.text(640, 162, 'PARTICIPATION AWARD SPIN', {
      fontFamily: 'Arial Black', fontSize: '38px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 7
    }).setOrigin(0.5);
    const subtitle = this.add.text(640, 208, 'Top 10 human racers are in the draw', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#9fefff'
    }).setOrigin(0.5);

    const leftCard = this.add.rectangle(360, 350, 200, 84, 0x173671, 0.9)
      .setStrokeStyle(2, 0x5f8de5, 0.8);
    const rightCard = this.add.rectangle(920, 350, 200, 84, 0x173671, 0.9)
      .setStrokeStyle(2, 0x5f8de5, 0.8);
    this.awardCard = this.add.rectangle(640, 350, 430, 126, 0x6c46d8, 1)
      .setStrokeStyle(5, 0xffffff, 0.96);
    this.awardLeftText = this.add.text(360, 350, '', {
      fontFamily: 'Arial Black', fontSize: '16px', color: '#b9d3ff', align: 'center'
    }).setOrigin(0.5);
    this.awardRightText = this.add.text(920, 350, '', {
      fontFamily: 'Arial Black', fontSize: '16px', color: '#b9d3ff', align: 'center'
    }).setOrigin(0.5);
    this.awardNameText = this.add.text(640, 350, '', {
      fontFamily: 'Arial Black', fontSize: '34px', color: '#ffffff', align: 'center',
      stroke: '#071943', strokeThickness: 6
    }).setOrigin(0.5);
    this.awardStatusText = this.add.text(640, 458, 'Spinning through the finalists…', {
      fontFamily: 'Arial Black', fontSize: '18px', color: '#7eeaff', align: 'center'
    }).setOrigin(0.5);
    const footer = this.add.text(640, 520, 'Everyone who finished in the human Top 10 has a chance', {
      fontFamily: 'Arial Black', fontSize: '14px', color: '#dcecff'
    }).setOrigin(0.5);

    this.awardOverlay = this.add.container(0, 0, [
      blocker, shadow, panel, this.awardTitleText, subtitle,
      leftCard, rightCard, this.awardCard, this.awardLeftText,
      this.awardRightText, this.awardNameText, this.awardStatusText, footer
    ]).setDepth(2600);
  }

  private renderAwardSpin(elapsed: number): void {
    if (!this.awardNameText || !this.awardLeftText || !this.awardRightText || !this.awardStatusText) return;
    const count = this.awardCandidates.length;
    const winnerIndex = this.awardCandidates.findIndex((player) => player.id === this.awardWinnerId);
    const totalSteps = Math.max(30, count * 7);
    const startIndex = ((winnerIndex - totalSteps) % count + count) % count;
    const progress = Phaser.Math.Clamp(elapsed / AWARD_SPIN_DURATION_MS, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const step = Math.min(totalSteps, Math.floor(totalSteps * eased));
    const index = (startIndex + step) % count;
    const current = this.awardCandidates[index];
    const previous = this.awardCandidates[(index - 1 + count) % count];
    const next = this.awardCandidates[(index + 1) % count];

    this.awardNameText.setText(current.name);
    fitText(this.awardNameText, 385, 34, 20);
    this.awardLeftText.setText(previous.name);
    fitText(this.awardLeftText, 175, 16, 10);
    this.awardRightText.setText(next.name);
    fitText(this.awardRightText, 175, 16, 10);
    this.awardStatusText.setText(progress < 0.72 ? 'Spinning through the finalists…' : 'Slowing down…');

    if (current.id !== this.lastSpinPlayerId) {
      this.lastSpinPlayerId = current.id;
      this.awardCard?.setFillStyle(PLAYER_COLORS[current.colorIndex % PLAYER_COLORS.length], 1);
      this.awardCard?.setScale(1);
      this.tweens.add({
        targets: this.awardCard,
        scaleX: 1.025,
        scaleY: 1.08,
        duration: 85,
        yoyo: true
      });
    }
  }

  private showAwardCelebration(): void {
    if (!this.awardWinner || !this.awardTitleText || !this.awardNameText || !this.awardStatusText) return;
    this.awardTitleText.setText('PARTICIPATION AWARD WINNER!');
    this.awardNameText.setText(this.awardWinner.name);
    fitText(this.awardNameText, 390, 38, 22);
    this.awardLeftText?.setText('⭐');
    this.awardRightText?.setText('⭐');
    this.awardStatusText.setText('Brilliant effort — congratulations!').setColor('#ffd84d');
    this.awardCard?.setFillStyle(COLORS.green, 1).setStrokeStyle(6, COLORS.yellow, 1);
    this.tweens.add({
      targets: this.awardCard,
      scaleX: 1.08,
      scaleY: 1.12,
      duration: 260,
      yoyo: true,
      repeat: 1,
      ease: 'Back.Out'
    });
    this.createAwardConfetti();
  }

  private createAwardConfetti(): void {
    this.awardConfetti?.destroy(true);
    const pieces: Phaser.GameObjects.GameObject[] = [];
    const colours = [COLORS.yellow, COLORS.cyan, COLORS.pink, COLORS.green, COLORS.orange, COLORS.purple];
    for (let i = 0; i < 72; i += 1) {
      const x = Phaser.Math.Between(190, 1090);
      const y = Phaser.Math.Between(85, 170);
      const piece = this.add.rectangle(x, y, Phaser.Math.Between(5, 11), Phaser.Math.Between(10, 20),
        colours[i % colours.length], 1).setAngle(Phaser.Math.Between(0, 180));
      pieces.push(piece);
      this.tweens.add({
        targets: piece,
        x: x + Phaser.Math.Between(-130, 130),
        y: Phaser.Math.Between(560, 700),
        angle: piece.angle + Phaser.Math.Between(220, 760),
        alpha: 0.15,
        duration: Phaser.Math.Between(1500, 2600),
        ease: 'Quad.In'
      });
    }
    this.awardConfetti = this.add.container(0, 0, pieces).setDepth(2700);
  }

  private isAwardRevealed(state: RoomSnapshot): boolean {
    return Boolean(
      state.participationAwardWinnerId
      && state.participationAwardSpinStartAt
      && net.now() >= state.participationAwardSpinStartAt + AWARD_SPIN_DURATION_MS
    );
  }

  private addAwardBadge(
    children: Phaser.GameObjects.GameObject[],
    x: number,
    y: number,
    width = 76,
    height = 18,
    fontSize = 8
  ): void {
    children.push(this.add.rectangle(x, y, width, height, 0xffd84d, 1)
      .setStrokeStyle(2, 0xffffff, 0.9));
    children.push(this.add.text(x, y, '★ AWARD', {
      fontFamily: 'Arial Black', fontSize: `${fontSize}px`, color: '#071943'
    }).setOrigin(0.5));
  }

  private render(state: RoomSnapshot): void {
    this.content?.destroy(true);

    // A player who joined during the final round remained a spectator and did
    // not compete, so they are not inserted into the final ranked results.
    const ranked = state.players
      .filter((p) => !p.waitingForNextRound)
      .sort(compareFinalPlayers);
    const me = state.players.find((p) => p.id === net.playerId);
    const meIndex = ranked.findIndex((p) => p.id === net.playerId);
    const spectator = me?.waitingForNextRound === true;
    const children: Phaser.GameObjects.GameObject[] = [];
    const awardRevealed = this.isAwardRevealed(state);

    children.push(addPanel(this, 640, 382, 1140, 590, 0.9));

    if (this.showAll && net.isHost) {
      this.renderFullBreakdown(ranked, state, children);
    } else {
      const rankMessage = spectator
        ? 'You joined during the final round and watched as a spectator'
        : `Your final rank: ${meIndex + 1} of ${ranked.length}`;
      children.push(this.add.text(640, 112, rankMessage, {
        fontFamily: 'Arial Black', fontSize: spectator ? '19px' : '24px', color: '#7eeaff',
        align: 'center', wordWrap: { width: 850 }
      }).setOrigin(0.5));

      this.renderPodium(ranked, state, children);
      children.push(this.add.text(900, 153, 'TOP 10', {
        fontFamily: 'Arial Black', fontSize: '25px', color: '#ffd84d'
      }).setOrigin(0.5));
      children.push(this.add.text(900, 174, 'Equal totals are ranked by accuracy', {
        fontFamily: 'Arial Black', fontSize: '11px', color: '#9fefff'
      }).setOrigin(0.5));

      ranked.slice(0, 10).forEach((p, index) => {
        const y = 202 + index * 36;
        const mine = p.id === net.playerId;
        const wonAward = awardRevealed && p.id === state.participationAwardWinnerId;
        children.push(this.add.rectangle(900, y, 390, 31,
          mine ? PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length] : 0x173671,
          mine ? 0.96 : 0.8));
        const name = this.add.text(720, y, `${index + 1}. ${p.name}${p.isBot ? ' [BOT]' : ''}`, {
          fontFamily: 'Arial Black', fontSize: '15px', color: mine ? '#071943' : '#ffffff'
        }).setOrigin(0, 0.5);
        fitText(name, wonAward ? 192 : 238, 15, 10);
        children.push(name);
        if (wonAward) this.addAwardBadge(children, 958, y, 68, 18, 8);
        const accuracy = accuracyPercent(p.totalScore, p.totalAttempts);
        children.push(this.add.text(1028, y, `${accuracy}%`, {
          fontFamily: 'Arial Black', fontSize: '12px', color: mine ? '#071943' : '#7eeaff'
        }).setOrigin(1, 0.5));
        children.push(this.add.text(1082, y, String(p.totalScore), {
          fontFamily: 'Arial Black', fontSize: '18px', color: mine ? '#071943' : '#ffd84d'
        }).setOrigin(1, 0.5));
      });

      if (!spectator && meIndex >= 10) {
        children.push(this.add.text(900, 596,
          `${meIndex + 1}. ${ranked[meIndex].name} — ${ranked[meIndex].totalScore} • ${accuracyPercent(ranked[meIndex].totalScore, ranked[meIndex].totalAttempts)}%`, {
            fontFamily: 'Arial Black', fontSize: '19px', color: '#ffd84d'
          }).setOrigin(0.5));
      }
    }

    if (net.isHost) {
      children.push(addButton(this, 350, 666, 210, 50,
        this.showAll ? 'SHOW PODIUM' : 'VIEW ALL 40',
        () => { this.showAll = !this.showAll; this.render(state); }, COLORS.purple, 17));
      children.push(addButton(this, 640, 666, 210, 50, 'PLAY AGAIN',
        () => net.send({ type: 'play_again' }), COLORS.orange, 18));
      children.push(addButton(this, 930, 666, 210, 50, 'RETURN TO LOBBY',
        () => net.send({ type: 'return_lobby' }), COLORS.blue, 16));
    }

    this.content = this.add.container(0, 0, children);
  }

  private renderFullBreakdown(
    ranked: PlayerSummary[],
    state: RoomSnapshot,
    children: Phaser.GameObjects.GameObject[]
  ): void {
    children.push(this.add.text(640, 108, 'FULL CLASS ROUND BREAKDOWN', {
      fontFamily: 'Arial Black', fontSize: '27px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 4
    }).setOrigin(0.5));

    children.push(this.add.text(640, 136,
      'RANKING: TOTAL, then ACCURACY   •   GREEN = that racer’s best round score', {
        fontFamily: 'Arial Black', fontSize: '12px', color: '#9fefff',
        align: 'center'
      }).setOrigin(0.5));

    const tableStarts = [82, 650];
    const rowWidth = 546;
    const rowHeight = 19;
    const rowStep = 22.2;
    const headerY = 160;
    const firstRowY = 184;

    tableStarts.forEach((startX) => {
      children.push(this.add.rectangle(startX + rowWidth / 2, headerY, rowWidth, 28, 0x081b4c, 0.99)
        .setStrokeStyle(2, COLORS.cyan, 0.85));

      const headers = [
        { x: startX + 17, text: '#', origin: 0.5 },
        { x: startX + 40, text: 'PLAYER', origin: 0 },
        { x: startX + 245, text: 'TOTAL', origin: 0.5 },
        { x: startX + 294, text: 'ACC', origin: 0.5 },
        { x: startX + 344, text: 'R1 +', origin: 0.5 },
        { x: startX + 394, text: 'R2 −', origin: 0.5 },
        { x: startX + 444, text: 'R3 ×', origin: 0.5 },
        { x: startX + 494, text: 'R4 ÷', origin: 0.5 }
      ];
      headers.forEach((header) => {
        children.push(this.add.text(header.x, headerY, header.text, {
          fontFamily: 'Arial Black', fontSize: header.text === 'PLAYER' ? '12px' : '11px',
          color: header.text === 'TOTAL' ? '#ffd84d' : '#ffffff'
        }).setOrigin(header.origin, 0.5));
      });
    });

    ranked.slice(0, 40).forEach((p, index) => {
      const tableIndex = index >= 20 ? 1 : 0;
      const row = index % 20;
      const startX = tableStarts[tableIndex];
      const y = firstRowY + row * rowStep;
      const mine = p.id === net.playerId;
      const podiumColor = index === 0
        ? 0xffd84d
        : index === 1
          ? 0xdbe5f4
          : index === 2
            ? 0xcd7f32
            : 0x5c82c7;
      const baseFill = row % 2 === 0 ? 0x173671 : 0x102d69;

      children.push(this.add.rectangle(startX + rowWidth / 2, y, rowWidth, rowHeight,
        mine ? PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length] : baseFill,
        mine ? 0.94 : 0.88)
        .setStrokeStyle(mine ? 2 : 1, mine ? COLORS.yellow : podiumColor, index < 3 || mine ? 0.95 : 0.5));

      children.push(this.add.text(startX + 17, y, String(index + 1), {
        fontFamily: 'Arial Black', fontSize: '11px',
        color: mine ? '#071943' : index < 3 ? '#ffd84d' : '#dcecff'
      }).setOrigin(0.5));

      const wonAward = this.isAwardRevealed(state) && p.id === state.participationAwardWinnerId;
      const name = this.add.text(startX + 40, y, `${p.name}${p.isBot ? ' [BOT]' : ''}`, {
        fontFamily: 'Arial Black', fontSize: '11px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(0, 0.5);
      fitText(name, wonAward ? 126 : 170, 11, 8);
      children.push(name);
      if (wonAward) this.addAwardBadge(children, startX + 201, y, 64, 15, 7);

      children.push(this.add.rectangle(startX + 245, y, 42, rowHeight - 3,
        mine ? 0xffd84d : 0x8b5712, 0.96));
      children.push(this.add.text(startX + 245, y, String(p.totalScore), {
        fontFamily: 'Arial Black', fontSize: '12px', color: '#ffffff',
        stroke: '#071943', strokeThickness: 2
      }).setOrigin(0.5));

      const overallAccuracy = accuracyPercent(p.totalScore, p.totalAttempts);
      children.push(this.add.rectangle(startX + 294, y, 43, rowHeight - 3,
        overallAccuracy >= 90 ? 0x1b8d5f : 0x244783, 0.96)
        .setStrokeStyle(1, overallAccuracy >= 90 ? 0x7fffc4 : 0x6c96df, 0.6));
      children.push(this.add.text(startX + 294, y, `${overallAccuracy}%`, {
        fontFamily: 'Arial Black', fontSize: '10px', color: '#ffffff'
      }).setOrigin(0.5));

      const roundScores = [0, 1, 2, 3].map((roundIndex) => p.roundScores[roundIndex] ?? 0);
      const bestRound = Math.max(...roundScores);
      const roundCentres = [344, 394, 444, 494];
      roundScores.forEach((score, roundIndex) => {
        const isBest = bestRound > 0 && score === bestRound;
        children.push(this.add.rectangle(startX + roundCentres[roundIndex], y, 43, rowHeight - 3,
          isBest ? COLORS.green : 0x244783, 0.96)
          .setStrokeStyle(1, isBest ? 0xffffff : 0x6c96df, isBest ? 0.9 : 0.45));
        children.push(this.add.text(startX + roundCentres[roundIndex], y, String(score), {
          fontFamily: 'Arial Black', fontSize: '11px', color: isBest ? '#071943' : '#ffffff'
        }).setOrigin(0.5));
      });
    });

    const nonPlayers = state.players.length - ranked.length;
    if (nonPlayers > 0) {
      children.push(this.add.text(640, 632,
        `${nonPlayers} late spectator${nonPlayers === 1 ? '' : 's'} not included in the final ranking`, {
          fontFamily: 'Arial Black', fontSize: '12px', color: '#9fc4ff'
        }).setOrigin(0.5));
    }
  }

  private renderPodium(
    ranked: RoomSnapshot['players'],
    state: RoomSnapshot,
    children: Phaser.GameObjects.GameObject[]
  ): void {
    const podium = [
      { rank: 1, x: 390, y: 300, h: 240, color: 0xffd84d, label: 'GOLD' },
      { rank: 2, x: 210, y: 350, h: 190, color: 0xdbe5f4, label: 'SILVER' },
      { rank: 3, x: 570, y: 385, h: 155, color: 0xcd7f32, label: 'BRONZE' }
    ];

    podium.forEach((slot) => {
      const p = ranked[slot.rank - 1];
      const centreY = slot.y + (240 - slot.h) / 2;
      children.push(this.add.rectangle(slot.x, centreY, 155, slot.h, slot.color, 0.96)
        .setStrokeStyle(4, 0xffffff, 0.9));
      children.push(this.add.text(slot.x, slot.y - slot.h / 2 - 38, String(slot.rank), {
        fontFamily: 'Arial Black', fontSize: '46px', color: '#ffffff',
        stroke: '#071943', strokeThickness: 8
      }).setOrigin(0.5));
      children.push(this.add.text(slot.x, centreY - slot.h / 2 + 20, slot.label, {
        fontFamily: 'Arial Black', fontSize: '16px', color: '#071943'
      }).setOrigin(0.5));

      if (p && this.isAwardRevealed(state) && p.id === state.participationAwardWinnerId) {
        this.addAwardBadge(children, slot.x, centreY - 45, 106, 20, 9);
      }

      if (p) {
        const name = this.add.text(slot.x, centreY - 10, p.name, {
          fontFamily: 'Arial Black', fontSize: '20px', color: '#071943', align: 'center'
        }).setOrigin(0.5);
        fitText(name, 140, 20, 12);
        children.push(name);
        children.push(this.add.text(slot.x, centreY + 30, `${p.totalScore}`, {
          fontFamily: 'Arial Black', fontSize: '31px', color: '#071943'
        }).setOrigin(0.5));
        children.push(this.add.text(slot.x, centreY + 62,
          `${accuracyPercent(p.totalScore, p.totalAttempts)}% accuracy`, {
            fontFamily: 'Arial Black', fontSize: '10px', color: '#071943'
          }).setOrigin(0.5));
      }
    });
  }
}
