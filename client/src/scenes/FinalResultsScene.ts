import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { RoomSnapshot } from '../types';
import { addButton, addGlowTitle, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';

export class FinalResultsScene extends BaseScene {
  private content?: Phaser.GameObjects.Container;
  private showAll = false;
  constructor() { super('FinalResultsScene'); }

  create(): void {
    this.drawArcadeBackground();

    // The title is deliberately left-aligned within the available top space so
    // it cannot sit underneath the Manage and Sound controls.
    addGlowTitle(this, 'SPEED MENTAL CHAMPIONS', 340, 42, 31);
    this.createRoomCodeBadge(690, 38, 200);
    this.createTopControls();
    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  protected onState(state: RoomSnapshot): void {
    this.createTopControls();
    this.render(state);
  }

  private render(state: RoomSnapshot): void {
    this.content?.destroy(true);

    // A player who joined during the final round remained a spectator and did
    // not compete, so they are not inserted into the final ranked results.
    const ranked = state.players
      .filter((p) => !p.waitingForNextRound)
      .sort((a, b) => b.totalScore - a.totalScore || a.name.localeCompare(b.name));
    const me = state.players.find((p) => p.id === net.playerId);
    const meIndex = ranked.findIndex((p) => p.id === net.playerId);
    const spectator = me?.waitingForNextRound === true;
    const children: Phaser.GameObjects.GameObject[] = [];

    // Raise the top edge of the results panel so the rank/results heading sits
    // comfortably inside the frame instead of touching its border.
    children.push(addPanel(this, 640, 382, 1140, 590, 0.9));

    if (this.showAll && net.isHost) {
      children.push(this.add.text(640, 112, 'FULL CLASS RESULTS', {
        fontFamily: 'Arial Black', fontSize: '28px', color: '#ffd84d'
      }).setOrigin(0.5));

      ranked.forEach((p, index) => {
        const col = Math.floor(index / 10);
        const row = index % 10;
        const x = 105 + col * 290;
        const y = 157 + row * 42;
        const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
        children.push(this.add.rectangle(x + 125, y, 268, 34, index < 3 ? color : 0x173671, 0.88)
          .setStrokeStyle(2, index < 3 ? 0xffd84d : 0x5c82c7, 0.9));
        children.push(this.add.text(x, y, `${index + 1}.`, {
          fontFamily: 'Arial Black', fontSize: '17px', color: '#ffd84d'
        }).setOrigin(0, 0.5));
        const name = this.add.text(x + 38, y, `${p.name}${p.isBot ? ' [BOT]' : ''}`, {
          fontFamily: 'Arial Black', fontSize: '16px', color: '#ffffff'
        }).setOrigin(0, 0.5);
        fitText(name, 155, 16, 11);
        children.push(name);
        children.push(this.add.text(x + 250, y, String(p.totalScore), {
          fontFamily: 'Arial Black', fontSize: '18px', color: '#ffffff'
        }).setOrigin(1, 0.5));
      });

      const nonPlayers = state.players.length - ranked.length;
      if (nonPlayers > 0) {
        children.push(this.add.text(640, 596,
          `${nonPlayers} late spectator${nonPlayers === 1 ? '' : 's'} not included in the final ranking`, {
            fontFamily: 'Arial Black', fontSize: '15px', color: '#9fc4ff'
          }).setOrigin(0.5));
      }
    } else {
      const rankMessage = spectator
        ? 'You joined during the final round and watched as a spectator'
        : `Your final rank: ${meIndex + 1} of ${ranked.length}`;
      children.push(this.add.text(640, 112, rankMessage, {
        fontFamily: 'Arial Black', fontSize: spectator ? '19px' : '24px', color: '#7eeaff',
        align: 'center', wordWrap: { width: 850 }
      }).setOrigin(0.5));

      this.renderPodium(ranked, children);
      children.push(this.add.text(900, 158, 'TOP 10', {
        fontFamily: 'Arial Black', fontSize: '25px', color: '#ffd84d'
      }).setOrigin(0.5));

      ranked.slice(0, 10).forEach((p, index) => {
        const y = 194 + index * 38;
        const mine = p.id === net.playerId;
        children.push(this.add.rectangle(900, y, 390, 31,
          mine ? PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length] : 0x173671,
          mine ? 0.96 : 0.8));
        const name = this.add.text(720, y, `${index + 1}. ${p.name}${p.isBot ? ' [BOT]' : ''}`, {
          fontFamily: 'Arial Black', fontSize: '16px', color: mine ? '#071943' : '#ffffff'
        }).setOrigin(0, 0.5);
        fitText(name, 285, 16, 11);
        children.push(name);
        children.push(this.add.text(1082, y, String(p.totalScore), {
          fontFamily: 'Arial Black', fontSize: '18px', color: mine ? '#071943' : '#ffd84d'
        }).setOrigin(1, 0.5));
      });

      if (!spectator && meIndex >= 10) {
        children.push(this.add.text(900, 596,
          `${meIndex + 1}. ${ranked[meIndex].name} — ${ranked[meIndex].totalScore}`, {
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
        children.push(this.add.text(slot.x, centreY + 35, `${p.totalScore}`, {
          fontFamily: 'Arial Black', fontSize: '32px', color: '#071943'
        }).setOrigin(0.5));
      }
    });
  }
}
