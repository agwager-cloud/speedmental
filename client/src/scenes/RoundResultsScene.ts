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
    addGlowTitle(this, 'ROUND COMPLETE!', 500, 50, 42);
    this.createRoomCodeBadge(110, 38, 150);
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

    children.push(addPanel(this, 640, 362, 950, 560, 0.92));
    children.push(this.add.text(640, 104, `Round ${state.roundIndex + 1}: ${state.operationName}`, {
      fontFamily: 'Arial Black', fontSize: '27px', color: '#ffd84d'
    }).setOrigin(0.5));

    const status = waiting
      ? state.roundIndex < 3
        ? `You joined late — you will play from Round ${state.roundIndex + 2}`
        : 'You joined during the final round and spectated this round'
      : `You finished ${myIndex + 1}${this.ordinal(myIndex + 1)} this round`;
    children.push(this.add.text(640, 137, status, {
      fontFamily: 'Arial Black', fontSize: waiting ? '19px' : '22px', color: '#7eeaff',
      align: 'center', wordWrap: { width: 820 }
    }).setOrigin(0.5));

    ranked.slice(0, 10).forEach((p, index) => {
      const y = 185 + index * 39;
      const mine = p.id === net.playerId;
      const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
      children.push(this.add.rectangle(640, y, 720, 32, mine ? color : 0x173671, mine ? 0.96 : 0.78)
        .setStrokeStyle(mine ? 3 : 1, mine ? 0xffd84d : 0x5c82c7, 1));
      children.push(this.add.text(310, y, `${index + 1}`, {
        fontFamily: 'Arial Black', fontSize: '19px', color: mine ? '#071943' : '#ffd84d'
      }).setOrigin(0.5));
      const name = this.add.text(350, y, p.name, {
        fontFamily: 'Arial Black', fontSize: '18px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(0, 0.5);
      fitText(name, 420, 18, 12);
      children.push(name);
      children.push(this.add.text(975, y, `${p.roundScore} correct`, {
        fontFamily: 'Arial Black', fontSize: '18px', color: mine ? '#071943' : '#ffffff'
      }).setOrigin(1, 0.5));
    });

    if (!waiting && myIndex >= 10) {
      children.push(this.add.text(640, 590,
        `Your position: ${myIndex + 1}${this.ordinal(myIndex + 1)} — ${ranked[myIndex].roundScore} correct`, {
          fontFamily: 'Arial Black', fontSize: '21px', color: '#ffd84d'
        }).setOrigin(0.5));
    } else if (waiting) {
      children.push(this.add.text(640, 590, 'Spectators are not included in this round’s ranking.', {
        fontFamily: 'Arial Black', fontSize: '17px', color: '#ffd84d'
      }).setOrigin(0.5));
    }

    if (net.isHost) {
      const isLast = state.roundIndex >= 3;
      children.push(addButton(this, 640, 650, 280, 58,
        isLast ? 'SHOW FINAL RESULTS' : 'START NEXT ROUND',
        () => net.send({ type: 'next_round' }), COLORS.orange, 20));
    } else {
      children.push(this.add.text(640, 650, 'Waiting for the teacher to continue…', {
        fontFamily: 'Arial Black', fontSize: '19px', color: '#dcecff'
      }).setOrigin(0.5));
    }

    this.content = this.add.container(0, 0, children);
  }

  private ordinal(value: number): string {
    const n = value % 100;
    if (n >= 11 && n <= 13) return 'th';
    return value % 10 === 1 ? 'st' : value % 10 === 2 ? 'nd' : value % 10 === 3 ? 'rd' : 'th';
  }
}
