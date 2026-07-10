import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import { addButton, addPanel, COLORS } from '../ui/theme';

export class StartScene extends BaseScene {
  private nameInput?: HTMLInputElement;
  private roomInput?: HTMLInputElement;
  private inputOverlay?: HTMLDivElement;
  private statusText?: Phaser.GameObjects.Text;
  private resizeObserver?: ResizeObserver;
  private resizeHandler?: () => void;
  private visualViewportHandler?: () => void;

  constructor() { super('StartScene'); }

  preload(): void {
    this.load.image('backgroundTitle', 'assets/backgroundTitle.jpg');
    if (!this.cache.audio.exists('backgroundMusic')) {
      this.load.audio('backgroundMusic', 'assets/background.mp3');
    }
  }

  create(): void {
    this.add.image(640, 360, 'backgroundTitle');
    this.createTopControls();

    const shade = this.add.rectangle(694, 455, 440, 395, 0x06133d, 0.78).setStrokeStyle(3, 0x43dfff, 0.84);
    shade.setBlendMode(Phaser.BlendModes.NORMAL);
    this.add.text(694, 290, 'ENTER THE ARENA', {
      fontFamily: 'Arial Black', fontSize: '28px', color: '#ffffff', stroke: '#0b225c', strokeThickness: 7
    }).setOrigin(0.5);

    this.createResponsiveInputs();

    addButton(this, 604, 495, 180, 58, 'HOST GAME', () => this.hostGame(), COLORS.orange, 20);
    addButton(this, 784, 495, 180, 58, 'JOIN GAME', () => this.joinGame(), COLORS.blue, 20);
    this.statusText = this.add.text(694, 555, 'Connecting to the classroom server…', {
      fontFamily: 'Arial', fontSize: '18px', color: '#dcecff', align: 'center', wordWrap: { width: 360 }
    }).setOrigin(0.5);
    addPanel(this, 694, 615, 360, 52, 0.72);
    this.add.text(694, 615, 'Fast facts • Live race • 4 rounds', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#ffd84d'
    }).setOrigin(0.5);

    const onConnection = (connected: boolean) => this.statusText?.setText(connected ? 'Connected — ready to play!' : 'Reconnecting to the server…');
    const onWelcome = () => this.statusText?.setText('Room joined — loading the current scene…');
    const onError = (message: string) => this.showToast(message, COLORS.red, 2400);
    const onState = (state: import('../types').RoomSnapshot) => { if (net.playerId) this.routeForPhase(state); };
    net.on('connection', onConnection);
    net.on('welcome', onWelcome);
    net.on('server_error', onError);
    net.on('state', onState);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      net.off('connection', onConnection);
      net.off('welcome', onWelcome);
      net.off('server_error', onError);
      net.off('state', onState);
      this.destroyResponsiveInputs();
    });

    net.connect();
  }

  /**
   * Native inputs are placed in a fixed HTML overlay and positioned from the
   * canvas bounding rectangle. This keeps them locked to Phaser world
   * coordinates even when FIT mode scales and letterboxes the 1280x720 canvas.
   */
  private createResponsiveInputs(): void {
    this.destroyResponsiveInputs();

    const overlay = document.createElement('div');
    overlay.className = 'sm-input-overlay';
    overlay.setAttribute('role', 'presentation');

    const name = document.createElement('input');
    name.className = 'sm-input';
    name.placeholder = 'Your name';
    name.maxLength = 16;
    name.autocomplete = 'off';
    name.spellcheck = false;
    name.setAttribute('aria-label', 'Your name');

    const room = document.createElement('input');
    room.className = 'sm-input';
    room.placeholder = '5-digit room code';
    room.maxLength = 5;
    room.inputMode = 'numeric';
    room.pattern = '[0-9]*';
    room.autocomplete = 'off';
    room.setAttribute('aria-label', '5-digit room code');
    room.addEventListener('input', () => {
      room.value = room.value.replace(/\D/g, '').slice(0, 5);
    });

    overlay.append(name, room);
    // Keep the native inputs in the same layout coordinate system as the
    // Phaser canvas. On iPadOS Safari the virtual keyboard pans the visual
    // viewport; a fixed body-level overlay can then drift away from the game.
    // Mounting it inside #game makes the inputs and canvas move together.
    const gameHost = document.getElementById('game');
    (gameHost ?? document.body).appendChild(overlay);

    this.inputOverlay = overlay;
    this.nameInput = name;
    this.roomInput = room;

    const reposition = () => {
      window.requestAnimationFrame(() => this.positionResponsiveInputs());
    };
    this.resizeHandler = reposition;

    window.addEventListener('resize', reposition);
    window.addEventListener('orientationchange', reposition);
    this.scale.on('resize', reposition);

    if (window.visualViewport) {
      this.visualViewportHandler = reposition;
      window.visualViewport.addEventListener('resize', reposition);
      window.visualViewport.addEventListener('scroll', reposition);
    }

    // Safari completes some keyboard and focus layout changes over several
    // frames. Recheck after focus/blur so the inputs remain locked to the
    // artwork rather than retaining a temporary keyboard-pan position.
    const settleAfterKeyboardChange = () => {
      reposition();
      window.setTimeout(reposition, 80);
      window.setTimeout(reposition, 280);
    };
    name.addEventListener('focus', settleAfterKeyboardChange);
    room.addEventListener('focus', settleAfterKeyboardChange);
    name.addEventListener('blur', settleAfterKeyboardChange);
    room.addEventListener('blur', settleAfterKeyboardChange);

    if ('ResizeObserver' in window) {
      this.resizeObserver = new ResizeObserver(reposition);
      this.resizeObserver.observe(this.game.canvas);
    }

    // Two animation frames allow Phaser's FIT calculations and CSS layout to settle.
    reposition();
    window.requestAnimationFrame(reposition);
  }

  private positionResponsiveInputs(): void {
    const canvas = this.game.canvas;
    const overlay = this.inputOverlay;
    const host = overlay?.parentElement;
    if (!canvas || !overlay || !host || !this.nameInput || !this.roomInput) return;

    const canvasRect = canvas.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

    const scaleX = canvasRect.width / 1280;
    const scaleY = canvasRect.height / 720;
    const scale = Math.min(scaleX, scaleY);

    // Size the overlay to the rendered canvas and position it relative to the
    // #game host. Relative coordinates are stable when iPadOS Safari opens,
    // closes or pans for the software keyboard.
    overlay.style.left = `${canvasRect.left - hostRect.left}px`;
    overlay.style.top = `${canvasRect.top - hostRect.top}px`;
    overlay.style.width = `${canvasRect.width}px`;
    overlay.style.height = `${canvasRect.height}px`;

    this.placeInput(this.nameInput, 694, 352, scaleX, scaleY, scale);
    this.placeInput(this.roomInput, 694, 418, scaleX, scaleY, scale);
  }

  private placeInput(
    input: HTMLInputElement,
    gameX: number,
    gameY: number,
    scaleX: number,
    scaleY: number,
    scale: number
  ): void {
    input.style.left = `${gameX * scaleX}px`;
    input.style.top = `${gameY * scaleY}px`;
    input.style.setProperty('--sm-scale', `${scale}`);
  }

  private destroyResponsiveInputs(): void {
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      window.removeEventListener('orientationchange', this.resizeHandler);
      this.scale.off('resize', this.resizeHandler);
    }
    if (window.visualViewport && this.visualViewportHandler) {
      window.visualViewport.removeEventListener('resize', this.visualViewportHandler);
      window.visualViewport.removeEventListener('scroll', this.visualViewportHandler);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.resizeHandler = undefined;
    this.visualViewportHandler = undefined;
    this.inputOverlay?.remove();
    this.inputOverlay = undefined;
    this.nameInput = undefined;
    this.roomInput = undefined;
  }

  private getName(): string {
    return (this.nameInput?.value ?? '').trim();
  }

  private hostGame(): void {
    const name = this.getName();
    if (name.length < 2) {
      this.showToast('Please enter a name with at least 2 characters.', COLORS.red);
      return;
    }
    net.hostRoom(name);
    this.statusText?.setText('Creating your classroom room…');
  }

  private joinGame(): void {
    const name = this.getName();
    const code = (this.roomInput?.value ?? '').trim();
    if (name.length < 2) {
      this.showToast('Please enter a name with at least 2 characters.', COLORS.red);
      return;
    }
    if (!/^\d{5}$/.test(code)) {
      this.showToast('Room codes must contain exactly 5 digits.', COLORS.red);
      return;
    }
    net.joinRoom(name, code);
    this.statusText?.setText('Joining the room…');
  }
}
