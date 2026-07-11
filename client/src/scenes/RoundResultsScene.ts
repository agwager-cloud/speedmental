import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { RoomSnapshot } from '../types';
import { addButton, addGlowTitle, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';

export class RoundResultsScene extends BaseScene {
  private content?: Phaser.GameObjects.Container;
  constructor() { super('RoundResultsScene'); }

  create(): void {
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
    const ranked = state.players
      .filter((p) => !p.waitingForNextRound)
      .sort((a, b) => b.roundScore - a.roundScore || b.totalScore - a.totalScore || a.name.localeCompare(b.name));
    const myIndex = ranked.findIndex((p) => p.id === net.playerId);
    const children: Phaser.GameObjects.GameObject[] = [];

    children.push(addPanel(this, 640, 380, 1140, 580, 0.93));
    children.push(this.add.text(640, 103, `Round ${state.roundIndex + 1}: ${state.operationName}`, {
      fontFamily: 'Arial Black', fontSize: '27px', color: '#ffd84d',
      stroke: '#071943', strokeThickness: 4
    }).setOrigin(0.5));

    const status = waiting
      ? state.roundIndex < 3
        ? `You joined late — you will race from Round ${state.roundIndex + 2}`
        : 'You joined during the final round and spectated this race'
      : `You crossed the line ${this.ordinal(myIndex + 1)} this round`;
    children.push(this.add.text(640, 137, status, {
      fontFamily: 'Arial Black', fontSize: waiting ? '18px' : '21px', color: '#7eeaff',
      align: 'center', wordWrap: { width: 860 }
    }).setOrigin(0.5));

    children.push(this.add.text(390, 172, 'ROUND TOP 10', {
      fontFamily: 'Arial Black', fontSize: '19px', color: '#ffffff'
    }).setOrigin(0.5));

    ranked.slice(0, 10).forEach((p, index) => {
      const y = 205 + index * 34;
      const mine = p.id === net.playerId;
      const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
      children.push(this.add.rectangle(390, y, 600, 28, mine ? color : 0x173671, mine ? 0.96 : 0.8)
        .setStrokeStyle(mine ? 3 : 1, mine ? 0xffd84d : 0x5c82c7, 1));
      children.push(this.add.text(108, y, `${index + 1}`, {
        fontFamily: 'Arial Black', fontSize: '17px', color: mine ? '#071943' : '#ffd84d'
      }).setOrigin(0.5));
      const name = this.add.text(136, y, `${p.name}${p.isBot ? '  [BOT]' : ''}`, {
        fontFamily: 'Arial Black', fontSize: '16px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(0, 0.5);
      fitText(name, 400, 16, 11);
      children.push(name);
      children.push(this.add.text(675, y, `${p.roundScore} correct`, {
        fontFamily: 'Arial Black', fontSize: '16px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(1, 0.5));
    });

    if (!waiting && me) {
      children.push(this.add.rectangle(970, 351, 370, 366, 0x0b225c, 0.98)
        .setStrokeStyle(3, COLORS.purple, 0.88));
      children.push(this.add.text(970, 187, 'YOUR RACE CARD', {
        fontFamily: 'Arial Black', fontSize: '21px', color: '#ffffff'
      }).setOrigin(0.5));
      children.push(this.add.text(970, 234, this.ordinal(myIndex + 1).toUpperCase(), {
        fontFamily: 'Arial Black', fontSize: '42px', color: '#ffd84d',
        stroke: '#071943', strokeThickness: 7
      }).setOrigin(0.5));
      children.push(this.add.text(970, 269, `${me.roundScore} CORRECT`, {
        fontFamily: 'Arial Black', fontSize: '16px', color: '#7eeaff'
      }).setOrigin(0.5));

      const accuracy = me.roundAttempts > 0 ? Math.round((me.roundScore / me.roundAttempts) * 100) : 0;
      const stats = [
        { label: 'OVERTAKES', value: String(me.roundOvertakes), color: '#52e58a' },
        { label: 'BEST STREAK', value: `×${me.bestStreak}`, color: '#ffd84d' },
        { label: 'ACCURACY', value: `${accuracy}%`, color: '#7eeaff' }
      ];
      stats.forEach((stat, index) => {
        const y = 319 + index * 57;
        children.push(this.add.rectangle(970, y, 310, 45, 0x15346f, 0.9)
          .setStrokeStyle(1, 0x5f8de5, 0.8));
        children.push(this.add.text(835, y, stat.label, {
          fontFamily: 'Arial Black', fontSize: '12px', color: '#c9dcff'
        }).setOrigin(0, 0.5));
        children.push(this.add.text(1110, y, stat.value, {
          fontFamily: 'Arial Black', fontSize: '23px', color: stat.color
        }).setOrigin(1, 0.5));
      });

      const recordLabel = state.roundIndex === 0
        ? `FIRST RACE RECORD: ${me.personalBestRoundScore}`
        : me.beatPersonalBest
          ? `NEW PERSONAL BEST!  ${me.personalBestRoundScore}`
          : `PERSONAL BEST: ${me.personalBestRoundScore}`;
      children.push(this.add.rectangle(970, 505, 310, 50,
        me.beatPersonalBest || state.roundIndex === 0 ? COLORS.orange : 0x173671,
        0.96).setStrokeStyle(2, COLORS.white, 0.75));
      children.push(this.add.text(970, 505, recordLabel, {
        fontFamily: 'Arial Black', fontSize: '14px', color: '#ffffff',
        align: 'center', wordWrap: { width: 290 }
      }).setOrigin(0.5));
    } else {
      children.push(this.add.rectangle(970, 351, 370, 366, 0x0b225c, 0.98)
        .setStrokeStyle(3, COLORS.cyan, 0.78));
      children.push(this.add.text(970, 300, 'SPECTATOR MODE', {
        fontFamily: 'Arial Black', fontSize: '25px', color: '#ffd84d'
      }).setOrigin(0.5));
      children.push(this.add.text(970, 370,
        'You were not included in this round ranking.\nYour racer joins at the next starting line.', {
          fontFamily: 'Arial Black', fontSize: '17px', color: '#ffffff',
          align: 'center', lineSpacing: 10, wordWrap: { width: 310 }
        }).setOrigin(0.5));
    }

    if (!waiting && myIndex >= 10 && me) {
      children.push(this.add.text(390, 563,
        `Your position: ${this.ordinal(myIndex + 1)} — ${me.roundScore} correct`, {
          fontFamily: 'Arial Black', fontSize: '19px', color: '#ffd84d'
        }).setOrigin(0.5));
    } else if (waiting) {
      children.push(this.add.text(390, 563, 'Spectators are not included in this round’s ranking.', {
        fontFamily: 'Arial Black', fontSize: '16px', color: '#ffd84d'
      }).setOrigin(0.5));
    }

    if (net.isHost) {
      const isLast = state.roundIndex >= 3;
      children.push(addButton(this, 640, 640, 300, 56,
        isLast ? 'SHOW FINAL RESULTS' : 'START NEXT ROUND',
        () => net.send({ type: 'next_round' }), COLORS.orange, 19));
    } else {
      children.push(this.add.text(640, 640, 'Waiting for the teacher to continue…', {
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
