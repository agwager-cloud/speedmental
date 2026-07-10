import Phaser from 'phaser';

export const COLORS = {
  navy: 0x071943,
  blue: 0x0b4fc9,
  cyan: 0x39ddff,
  yellow: 0xffd84d,
  orange: 0xff7a1a,
  pink: 0xff4fbe,
  purple: 0x8f5cff,
  green: 0x41e681,
  red: 0xff5364,
  white: 0xffffff,
  panel: 0x0b225c
};

export const PLAYER_COLORS = [
  0x49d6ff, 0xffc94a, 0xff6fae, 0x8d7cff, 0x52e58a,
  0xff8b4f, 0x40c7b7, 0xf1ed55, 0xb96bff, 0x69a7ff
];

export function addButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  onClick: () => void,
  fill = COLORS.blue,
  fontSize = 24
): Phaser.GameObjects.Container {
  const shadow = scene.add.rectangle(0, 6, width, height, 0x000000, 0.28).setOrigin(0.5);
  const bg = scene.add.rectangle(0, 0, width, height, fill, 1).setOrigin(0.5).setStrokeStyle(3, COLORS.white, 0.88);
  const shine = scene.add.rectangle(0, -height * 0.23, width - 8, height * 0.38, 0xffffff, 0.12).setOrigin(0.5);
  const text = scene.add.text(0, 0, label, {
    fontFamily: 'Arial Black, Arial', fontSize: `${fontSize}px`, color: '#ffffff', align: 'center', stroke: '#071943', strokeThickness: 4
  }).setOrigin(0.5);
  const c = scene.add.container(x, y, [shadow, bg, shine, text]);
  c.setSize(width, height).setInteractive({ useHandCursor: true });
  c.on('pointerover', () => c.setScale(1.035));
  c.on('pointerout', () => c.setScale(1));
  c.on('pointerdown', () => c.setScale(0.97));
  c.on('pointerup', () => { c.setScale(1.035); onClick(); });
  c.setData('labelText', text);
  c.setData('bg', bg);
  return c;
}

export function addPanel(scene: Phaser.Scene, x: number, y: number, width: number, height: number, alpha = 0.92): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(x, y, width, height, COLORS.panel, alpha)
    .setStrokeStyle(3, COLORS.cyan, 0.72);
}

export function fitText(text: Phaser.GameObjects.Text, maxWidth: number, maxFont = 24, minFont = 13): void {
  let size = maxFont;
  text.setFontSize(size);
  while (text.width > maxWidth && size > minFont) {
    size -= 1;
    text.setFontSize(size);
  }
}

export function addGlowTitle(scene: Phaser.Scene, text: string, x = 640, y = 54, size = 46): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, {
    fontFamily: 'Arial Black, Arial', fontSize: `${size}px`, color: '#ffffff',
    stroke: '#101f6e', strokeThickness: 10, shadow: { color: '#39ddff', blur: 16, fill: true }
  }).setOrigin(0.5);
}
