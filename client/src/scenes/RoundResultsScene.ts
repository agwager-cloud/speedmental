import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { RoomSnapshot } from '../types';
import { addButton, addGlowTitle, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';
import { accuracyPercent, compareRoundPlayers } from '../utils/ranking';

export class RoundResultsScene extends BaseScene {
  private content?: Phaser.GameObjects.Container;
  private resultAudioPlayed = false;
  constructor() { super('RoundResultsScene'); }

  create(): void {
    // Phaser reuses scene instances. Reset this flag every time the scene starts
    // so the finish sound plays at the end of all four rounds, not just the
    // first time this scene was created.
    this.resultAudioPlayed = false;
    this.drawArcadeBackground();
    addGlowTitle(this, 'ROUND COMPLETE!', 380, 42, 36);
    this.createRoomCodeBadge(690, 38, 200);
    this.createTopControls();
    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  protected onState(state: RoomSnapshot): void {
    this.content?.destroy(true);
    this.createTopControls();

    const me = state.players.find((p) => p.id === net.playerId);
    const waiting = me?.waitingForNextRound === true;

    if (!this.resultAudioPlayed) {
      this.resultAudioPlayed = true;
      this.playSoundEffect('finishLine', {
        volume: 0.8,
        channel: 'results-main',
        duckMusicMs: 1650,
        duckVolume: 0.07
      });
      if (me?.beatPersonalBest) {
        this.playSoundEffect('personalBest', {
          volume: 0.84,
          channel: 'results-award',
          delayMs: 1600,
          duckMusicMs: 950,
          duckVolume: 0.08
        });
      }
    }
    const ranked = state.players
      .filter((p) => !p.waitingForNextRound)
      .sort(compareRoundPlayers);
    const myIndex = ranked.findIndex((p) => p.id === net.playerId);
    const children: Phaser.GameObjects.GameObject[] = [];

    // The content frame begins below the fixed top control strip. All headings
    // sit at least 20px inside the frame, including the longer Round 3 and 4 titles.
    children.push(addPanel(this, 640, 389, 1140, 570, 0.93));

    const roundHeading = this.add.text(640, 130, `Round ${state.roundIndex + 1}: ${state.operationName}`, {
      fontFamily: 'Arial Black', fontSize: '26px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 4
    }).setOrigin(0.5);
    fitText(roundHeading, 900, 26, 20);
    children.push(roundHeading);

    const status = waiting
      ? state.roundIndex < 3
        ? `You joined late — you will race from Round ${state.roundIndex + 2}`
        : 'You joined during the final round and spectated this race'
      : `You crossed the line ${this.ordinal(myIndex + 1)} this round`;
    children.push(this.add.text(640, 163, status, {
      fontFamily: 'Arial Black', fontSize: waiting ? '17px' : '20px', color: '#7eeaff',
      align: 'center', wordWrap: { width: 860 }
    }).setOrigin(0.5));

    children.push(this.add.text(390, 198, 'ROUND TOP 10 • TIES BY ACCURACY', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#ffffff'
    }).setOrigin(0.5));

    ranked.slice(0, 10).forEach((p, index) => {
      const y = 229 + index * 31.5;
      const mine = p.id === net.playerId;
      const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
      children.push(this.add.rectangle(390, y, 600, 26, mine ? color : 0x173671, mine ? 0.96 : 0.8)
        .setStrokeStyle(mine ? 3 : 1, mine ? 0xffd84d : 0x5c82c7, 1));
      children.push(this.add.text(108, y, `${index + 1}`, {
        fontFamily: 'Arial Black', fontSize: '16px', color: mine ? '#071943' : '#ffd84d'
      }).setOrigin(0.5));
      const name = this.add.text(136, y, `${p.name}${p.isBot ? '  [BOT]' : ''}`, {
        fontFamily: 'Arial Black', fontSize: '15px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(0, 0.5);
      fitText(name, 400, 15, 11);
      children.push(name);
      const accuracy = accuracyPercent(p.roundScore, p.roundAttempts);
      children.push(this.add.text(675, y, `${p.roundScore} correct  •  ${accuracy}%`, {
        fontFamily: 'Arial Black', fontSize: '13px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(1, 0.5));
    });

    if (!waiting && me) {
      children.push(this.add.rectangle(970, 379, 370, 340, 0x0b225c, 0.98)
        .setStrokeStyle(3, COLORS.purple, 0.88));
      children.push(this.add.text(970, 231, 'YOUR RACE CARD', {
        fontFamily: 'Arial Black', fontSize: '21px', color: '#ffffff'
      }).setOrigin(0.5));
      children.push(this.add.text(970, 278, this.ordinal(myIndex + 1).toUpperCase(), {
        fontFamily: 'Arial Black', fontSize: '42px', color: '#ffd84d',
        stroke: '#071943', strokeThickness: 7
      }).setOrigin(0.5));
      children.push(this.add.text(970, 313, `${me.roundScore} CORRECT`, {
        fontFamily: 'Arial Black', fontSize: '16px', color: '#7eeaff'
      }).setOrigin(0.5));

      const accuracy = accuracyPercent(me.roundScore, me.roundAttempts);
      const stats = [
        { label: 'OVERTAKES', value: String(me.roundOvertakes), color: '#52e58a' },
        { label: 'BEST STREAK', value: `×${me.bestStreak}`, color: '#ffd84d' },
        { label: 'ACCURACY', value: `${accuracy}%`, color: '#7eeaff' }
      ];
      stats.forEach((stat, index) => {
        const y = 361 + index * 53;
        children.push(this.add.rectangle(970, y, 310, 42, 0x15346f, 0.9)
          .setStrokeStyle(1, 0x5f8de5, 0.8));
        children.push(this.add.text(835, y, stat.label, {
          fontFamily: 'Arial Black', fontSize: '12px', color: '#c9dcff'
        }).setOrigin(0, 0.5));
        children.push(this.add.text(1110, y, stat.value, {
          fontFamily: 'Arial Black', fontSize: '22px', color: stat.color
        }).setOrigin(1, 0.5));
      });

      const recordLabel = state.roundIndex === 0
        ? `FIRST RACE RECORD: ${me.personalBestRoundScore}`
        : me.beatPersonalBest
          ? `NEW PERSONAL BEST!  ${me.personalBestRoundScore}`
          : `PERSONAL BEST: ${me.personalBestRoundScore}`;
      children.push(this.add.rectangle(970, 525, 310, 45,
        me.beatPersonalBest || state.roundIndex === 0 ? COLORS.orange : 0x173671,
        0.96).setStrokeStyle(2, COLORS.white, 0.75));
      children.push(this.add.text(970, 525, recordLabel, {
        fontFamily: 'Arial Black', fontSize: '13px', color: '#ffffff',
        align: 'center', wordWrap: { width: 290 }
      }).setOrigin(0.5));
    } else {
      children.push(this.add.rectangle(970, 379, 370, 340, 0x0b225c, 0.98)
        .setStrokeStyle(3, COLORS.cyan, 0.78));
      children.push(this.add.text(970, 300, 'SPECTATOR MODE', {
        fontFamily: 'Arial Black', fontSize: '25px', color: '#ffd84d'
      }).setOrigin(0.5));
      children.push(this.add.text(970, 385,
        'You were not included in this round ranking.\nYour racer joins at the next starting line.', {
          fontFamily: 'Arial Black', fontSize: '17px', color: '#ffffff',
          align: 'center', lineSpacing: 10, wordWrap: { width: 310 }
        }).setOrigin(0.5));
    }

    if (!waiting && myIndex >= 10 && me) {
      children.push(this.add.text(390, 558,
        `Your position: ${this.ordinal(myIndex + 1)} — ${me.roundScore} correct`, {
          fontFamily: 'Arial Black', fontSize: '18px', color: '#ffd84d'
        }).setOrigin(0.5));
    } else if (waiting) {
      children.push(this.add.text(390, 558, 'Spectators are not included in this round’s ranking.', {
        fontFamily: 'Arial Black', fontSize: '15px', color: '#ffd84d'
      }).setOrigin(0.5));
    }

    if (net.isHost) {
      const isLast = state.roundIndex >= 3;
      children.push(addButton(this, 640, 641, 300, 54,
        isLast ? 'SHOW FINAL RESULTS' : 'START NEXT ROUND',
        () => net.send({ type: 'next_round' }), COLORS.orange, 19));
    } else {
      children.push(this.add.text(640, 641, 'Waiting for the teacher to continue…', {
        fontFamily: 'Arial Black', fontSize: '18px', color: '#dcecff'
      }).setOrigin(0.5));
    }

    this.content = this.add.container(0, 0, children);
  }

  private ordinal(value: number): string {
    const n = value % 100;
    if (n >= 11 && n <= 13) return `${value}th`;
    return `${value}${value % 10 === 1 ? 'st' : value % 10 === 2 ? 'nd' : value % 10 === 3 ? 'rd' : 'th'}`;
  }
}
