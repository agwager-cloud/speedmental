import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import type { Difficulty, GameSettings, RoomSnapshot } from '../types';
import { addButton, addGlowTitle, addPanel, COLORS, fitText, PLAYER_COLORS } from '../ui/theme';

export class LobbyScene extends BaseScene {
  private playerLayer?: Phaser.GameObjects.Container;
  private settingsLayer?: Phaser.GameObjects.Container;
  private countText?: Phaser.GameObjects.Text;

  constructor() { super('LobbyScene'); }

  create(): void {
    this.drawArcadeBackground();

    addGlowTitle(this, 'SPEED MENTAL LOBBY', 470, 45, 40);
    this.add.text(54, 82, `ROOM ${net.roomCode}`, {
      fontFamily: 'Arial Black', fontSize: '24px', color: '#ffd84d'
    });
    this.countText = this.add.text(912, 82, '0 / 40', {
      fontFamily: 'Arial Black', fontSize: '22px', color: '#ffffff'
    }).setOrigin(1, 0);

    addPanel(this, 480, 392, 900, 572, 0.82);
    addPanel(this, 1100, 392, 320, 572, 0.9);

    this.createTopControls();
    this.bindNetwork();
    if (this.snapshot) this.onState(this.snapshot);
  }

  protected onState(state: RoomSnapshot): void {
    this.renderPlayers(state);
    this.renderSettings(state);
    this.createTopControls();
  }

  private renderPlayers(state: RoomSnapshot): void {
    this.playerLayer?.destroy(true);
    const children: Phaser.GameObjects.GameObject[] = [];
    this.countText?.setText(`${state.players.length} / 40`);

    const cardWidth = 96;
    const cardHeight = 76;
    const startX = 54;
    const startY = 145;
    const columnStep = 109;
    const rowStep = 99;

    state.players.forEach((p, index) => {
      const col = index % 8;
      const row = Math.floor(index / 8);
      const x = startX + col * columnStep;
      const y = startY + row * rowStep;
      const color = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];

      const shadow = this.add.rectangle(x + 3, y + 5, cardWidth, cardHeight, 0x000000, 0.25).setOrigin(0);
      const card = this.add.rectangle(x, y, cardWidth, cardHeight, color, 0.94)
        .setOrigin(0)
        .setStrokeStyle(3, 0xffffff, 0.82);
      const initial = this.add.circle(x + cardWidth / 2, y + 24, 17, 0x071943, 0.88);
      const letter = this.add.text(x + cardWidth / 2, y + 24, p.name.charAt(0).toUpperCase(), {
        fontFamily: 'Arial Black', fontSize: '20px', color: '#ffffff'
      }).setOrigin(0.5);
      const name = this.add.text(x + cardWidth / 2, y + 57, p.name, {
        fontFamily: 'Arial Black', fontSize: '14px', color: '#071943', align: 'center'
      }).setOrigin(0.5);
      fitText(name, 86, 14, 9);

      children.push(shadow, card, initial, letter, name);
      if (p.isHost) {
        children.push(this.add.text(x + 5, y + 4, 'HOST', {
          fontFamily: 'Arial Black', fontSize: '8px', color: '#ffffff',
          backgroundColor: '#ff7a1a', padding: { x: 4, y: 2 }
        }));
      }
    });

    for (let i = state.players.length; i < 40; i += 1) {
      const col = i % 8;
      const row = Math.floor(i / 8);
      const x = startX + col * columnStep;
      const y = startY + row * rowStep;
      children.push(this.add.rectangle(x, y, cardWidth, cardHeight, 0x18366f, 0.35)
        .setOrigin(0)
        .setStrokeStyle(2, 0x6e8fd4, 0.28));
    }

    this.playerLayer = this.add.container(0, 0, children);
  }

  private renderSettings(state: RoomSnapshot): void {
    this.settingsLayer?.destroy(true);
    const children: Phaser.GameObjects.GameObject[] = [];

    children.push(this.add.text(1100, 119, 'HOST SETTINGS', {
      fontFamily: 'Arial Black', fontSize: '23px', color: '#ffffff'
    }).setOrigin(0.5));

    const rows = [
      { label: 'Round time', value: `${state.settings.durationSeconds} seconds`, index: 0 },
      { label: 'Difficulty', value: this.prettyDifficulty(state.settings.difficulty), index: 1 },
      {
        label: 'Tables',
        value: state.settings.difficulty === 'foundation'
          ? '2, 5 & 10 only'
          : `Up to ${state.settings.multiplicationMax} ×`,
        index: 2
      },
      {
        label: 'Negative numbers',
        value: state.settings.allowNegatives ? 'Enabled' : 'Positive only',
        index: 3
      }
    ];

    rows.forEach((row, position) => {
      const y = 158 + position * 70;
      children.push(this.add.text(965, y, row.label, {
        fontFamily: 'Arial Black', fontSize: '14px', color: '#80eaff'
      }));
      const valueText = this.add.text(965, y + 25, row.value, {
        fontFamily: 'Arial Black', fontSize: '17px', color: '#ffffff'
      });
      fitText(valueText, 158, 17, 12);
      children.push(valueText);

      if (!net.isHost) return;

      if (row.index === 2 && state.settings.difficulty === 'foundation') {
        children.push(this.add.text(1200, y + 27, 'FIXED', {
          fontFamily: 'Arial Black', fontSize: '12px', color: '#ffd84d',
          backgroundColor: '#18366f', padding: { x: 12, y: 8 }
        }).setOrigin(0.5));
      } else if (row.index === 3) {
        children.push(addButton(
          this,
          1200,
          y + 27,
          96,
          36,
          state.settings.allowNegatives ? 'ON' : 'OFF',
          () => this.cycleSetting(row.index, state.settings),
          state.settings.allowNegatives ? COLORS.green : COLORS.red,
          14
        ));
      } else {
        children.push(addButton(
          this,
          1200,
          y + 27,
          96,
          36,
          'CHANGE',
          () => this.cycleSetting(row.index, state.settings),
          COLORS.purple,
          12
        ));
      }
    });

    children.push(this.add.text(1100, 438, 'ROUND ORDER', {
      fontFamily: 'Arial Black', fontSize: '14px', color: '#ffffff'
    }).setOrigin(0.5));

    const rounds = ['1  ADDITION', '2  SUBTRACTION', '3  MULTIPLICATION', '4  DIVISION'];
    rounds.forEach((round, index) => {
      children.push(this.add.text(984, 463 + index * 29, round, {
        fontFamily: 'Arial Black', fontSize: '14px',
        color: ['#49d6ff', '#ffc94a', '#ff6fae', '#52e58a'][index]
      }));
    });

    children.push(this.add.text(1100, 589, state.settings.allowNegatives
      ? 'Negative answers: press − first'
      : 'All questions use positive answers', {
      fontFamily: 'Arial Black', fontSize: '11px', color: '#a9c8ff',
      align: 'center', wordWrap: { width: 270 }
    }).setOrigin(0.5));

    if (net.isHost) {
      children.push(addButton(this, 1100, 648, 252, 54, 'START ROUND 1',
        () => net.send({ type: 'start_game' }), COLORS.orange, 19));
    } else {
      children.push(this.add.text(1100, 646, 'Waiting for the teacher…', {
        fontFamily: 'Arial Black', fontSize: '16px', color: '#ffd84d',
        align: 'center', wordWrap: { width: 250 }
      }).setOrigin(0.5));
    }

    this.settingsLayer = this.add.container(0, 0, children);
  }

  private prettyDifficulty(value: Difficulty): string {
    return value === 'foundation' ? 'Foundation' : value === 'standard' ? 'Standard' : 'Challenge';
  }

  private cycleSetting(index: number, current: GameSettings): void {
    const next: GameSettings = { ...current };
    if (index === 0) {
      const values = [30, 45, 60, 90];
      next.durationSeconds = values[(values.indexOf(current.durationSeconds) + 1) % values.length];
    } else if (index === 1) {
      const values: Difficulty[] = ['foundation', 'standard', 'challenge'];
      next.difficulty = values[(values.indexOf(current.difficulty) + 1) % values.length];
    } else if (index === 2) {
      next.multiplicationMax = current.multiplicationMax === 10 ? 12 : 10;
    } else {
      next.allowNegatives = !current.allowNegatives;
    }
    net.send({ type: 'update_settings', settings: next });
  }
}
