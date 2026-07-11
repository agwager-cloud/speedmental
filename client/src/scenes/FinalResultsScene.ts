import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { PlayerSummary, RoomSnapshot } from '../types';
import { addButton, addGlowTitle, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';
import { accuracyPercent, compareFinalPlayers } from '../utils/ranking';

export class FinalResultsScene extends BaseScene {
  private content?: Phaser.GameObjects.Container;
  private showAll = false;
  private podiumAudioPlayed = false;
  constructor() { super('FinalResultsScene'); }

  create(): void {
    // Reset scene-local presentation state when a new game reaches the final
    // results after Play Again.
    this.podiumAudioPlayed = false;
    this.showAll = false;
    this.drawArcadeBackground();

    // Left aligned within the clear space before the fixed host controls.
    addGlowTitle(this, 'SPEED MENTAL CHAMPIONS', 340, 42, 31);
    this.createRoomCodeBadge(690, 38, 200);
    this.createTopControls();
    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  protected onState(state: RoomSnapshot): void {
    this.createTopControls();
    if (!this.podiumAudioPlayed) {
      this.podiumAudioPlayed = true;
      this.playSoundEffect('podium', {
        volume: 0.88,
        channel: 'final-results',
        duckMusicMs: 1850,
        duckVolume: 0.07
      });
    }
    this.render(state);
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

      this.renderPodium(ranked, children);
      children.push(this.add.text(900, 153, 'TOP 10', {
        fontFamily: 'Arial Black', fontSize: '25px', color: '#ffd84d'
      }).setOrigin(0.5));
      children.push(this.add.text(900, 174, 'Equal totals are ranked by accuracy', {
        fontFamily: 'Arial Black', fontSize: '11px', color: '#9fefff'
      }).setOrigin(0.5));

      ranked.slice(0, 10).forEach((p, index) => {
        const y = 202 + index * 36;
        const mine = p.id === net.playerId;
        children.push(this.add.rectangle(900, y, 390, 31,
          mine ? PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length] : 0x173671,
          mine ? 0.96 : 0.8));
        const name = this.add.text(720, y, `${index + 1}. ${p.name}${p.isBot ? ' [BOT]' : ''}`, {
          fontFamily: 'Arial Black', fontSize: '15px', color: mine ? '#071943' : '#ffffff'
        }).setOrigin(0, 0.5);
        fitText(name, 238, 15, 10);
        children.push(name);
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

      const name = this.add.text(startX + 40, y, `${p.name}${p.isBot ? ' [BOT]' : ''}`, {
        fontFamily: 'Arial Black', fontSize: '11px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(0, 0.5);
      fitText(name, 170, 11, 8);
      children.push(name);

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

  private renderPodium(ranked: RoomSnapshot['players'], children: Phaser.GameObjects.GameObject[]): void {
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
