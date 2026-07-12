import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { net } from '../net/NetClient';
import { addButton, addPanel, COLORS } from '../ui/theme';
import { blurNativeTextEntry } from '../ui/domInputGuard';

export class StartScene extends BaseScene {
  private nameInput?: HTMLInputElement;
  private roomInput?: HTMLInputElement;
  private inputOverlay?: HTMLDivElement;
  private statusText?: Phaser.GameObjects.Text;
  private hostButton?: Phaser.GameObjects.Container;
  private joinButton?: Phaser.GameObjects.Container;
  private roomRequestTimer?: Phaser.Time.TimerEvent;
  private wakeMessageTimer?: Phaser.Time.TimerEvent;
  private longWakeMessageTimer?: Phaser.Time.TimerEvent;
  private roomRequestPending = false;
  private resizeObserver?: ResizeObserver;
  private resizeHandler?: () => void;
  private visualViewportHandler?: () => void;
  private roomSanitiseHandler?: () => void;
  private keyboardSettleHandler?: () => void;
  private positionFrame = 0;
  private settleTimers: number[] = [];

  constructor() { super('StartScene'); }

  preload(): void {
    this.load.image('backgroundTitle', 'assets/backgroundTitle.jpg?v=25');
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

    this.hostButton = addButton(this, 604, 495, 180, 58, 'HOST GAME', () => this.hostGame(), COLORS.orange, 20);
    this.joinButton = addButton(this, 784, 495, 180, 58, 'JOIN GAME', () => this.joinGame(), COLORS.blue, 20);
    this.setRoomButtonsEnabled(net.connected);
    this.statusText = this.add.text(694, 555, 'Connecting to the classroom server…', {
      fontFamily: 'Arial', fontSize: '18px', color: '#dcecff', align: 'center', wordWrap: { width: 360 }
    }).setOrigin(0.5);
    addPanel(this, 694, 615, 360, 52, 0.72);
    this.add.text(694, 615, 'Fast facts • Live race • 4 rounds', {
      fontFamily: 'Arial Black', fontSize: '17px', color: '#ffd84d'
    }).setOrigin(0.5);

    const onConnection = (connected: boolean) => {
      if (connected) {
        this.clearWakeStatusTimers();
        this.statusText?.setText(this.roomRequestPending
          ? 'Connected — sending your room request…'
          : 'Connected — ready to play!');
        this.setRoomButtonsEnabled(!this.roomRequestPending);
      } else {
        this.setRoomButtonsEnabled(false);
        this.scheduleWakeStatusMessages();
        this.statusText?.setText('Connecting to the classroom server…');
      }
    };
    const onConnectionProgress = (elapsedMs: number) => {
      if (net.connected) return;
      this.setRoomButtonsEnabled(false);
      if (elapsedMs >= 3_000) {
        this.statusText?.setText('Free server is waking up — this can take up to 60 seconds. Please wait…');
      }
    };
    const onWelcome = () => {
      this.clearRoomRequestTimer();
      this.statusText?.setText('Room joined — loading the current scene…');
    };
    const onError = (message: string) => {
      this.roomRequestPending = false;
      this.clearRoomRequestTimer();
      this.setInputsEnabled(true);
      this.setRoomButtonsEnabled(net.connected);
      this.showToast(message, COLORS.red, 3200);
    };
    const onState = (state: import('../types').RoomSnapshot) => { if (net.playerId) this.routeForPhase(state); };
    net.on('connection', onConnection);
    net.on('connection_progress', onConnectionProgress);
    net.on('welcome', onWelcome);
    net.on('server_error', onError);
    net.on('state', onState);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      net.off('connection', onConnection);
      net.off('connection_progress', onConnectionProgress);
      net.off('welcome', onWelcome);
      net.off('server_error', onError);
      net.off('state', onState);
      this.clearWakeStatusTimers();
      this.clearRoomRequestTimer();
      this.destroyResponsiveInputs();
    });

    this.scheduleWakeStatusMessages();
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
    this.roomSanitiseHandler = () => {
      room.value = room.value.replace(/\D/g, '').slice(0, 5);
    };
    room.addEventListener('input', this.roomSanitiseHandler);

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
      window.cancelAnimationFrame(this.positionFrame);
      this.positionFrame = window.requestAnimationFrame(() => this.positionResponsiveInputs());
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
    this.keyboardSettleHandler = () => {
      this.settleTimers.forEach((timer) => window.clearTimeout(timer));
      this.settleTimers = [];
      reposition();
      this.settleTimers.push(window.setTimeout(reposition, 80));
      this.settleTimers.push(window.setTimeout(reposition, 280));
    };
    name.addEventListener('focus', this.keyboardSettleHandler);
    room.addEventListener('focus', this.keyboardSettleHandler);
    name.addEventListener('blur', this.keyboardSettleHandler);
    room.addEventListener('blur', this.keyboardSettleHandler);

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
    // Blur before removal. iPadOS can keep a detached input as its keyboard
    // target if the element is removed while still focused in fullscreen.
    this.nameInput?.blur();
    this.roomInput?.blur();
    blurNativeTextEntry();

    if (this.nameInput && this.keyboardSettleHandler) {
      this.nameInput.removeEventListener('focus', this.keyboardSettleHandler);
      this.nameInput.removeEventListener('blur', this.keyboardSettleHandler);
    }
    if (this.roomInput && this.keyboardSettleHandler) {
      this.roomInput.removeEventListener('focus', this.keyboardSettleHandler);
      this.roomInput.removeEventListener('blur', this.keyboardSettleHandler);
    }
    if (this.roomInput && this.roomSanitiseHandler) {
      this.roomInput.removeEventListener('input', this.roomSanitiseHandler);
    }

    this.nameInput && (this.nameInput.readOnly = true);
    this.roomInput && (this.roomInput.readOnly = true);
    this.nameInput && (this.nameInput.disabled = true);
    this.roomInput && (this.roomInput.disabled = true);

    window.cancelAnimationFrame(this.positionFrame);
    this.positionFrame = 0;
    this.settleTimers.forEach((timer) => window.clearTimeout(timer));
    this.settleTimers = [];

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
    this.roomSanitiseHandler = undefined;
    this.keyboardSettleHandler = undefined;
    this.inputOverlay?.remove();
    this.inputOverlay = undefined;
    this.nameInput = undefined;
    this.roomInput = undefined;
  }

  private setRoomButtonsEnabled(enabled: boolean): void {
    for (const button of [this.hostButton, this.joinButton]) {
      if (!button) continue;
      if (enabled) {
        button.setInteractive({ useHandCursor: true }).setAlpha(1);
      } else {
        button.disableInteractive().setAlpha(0.52);
      }
    }
  }

  private scheduleWakeStatusMessages(): void {
    this.clearWakeStatusTimers();
    if (net.connected) return;
    this.wakeMessageTimer = this.time.delayedCall(2_500, () => {
      if (!net.connected) {
        this.statusText?.setText('Free server is waking up — this can take up to 60 seconds. Please wait…');
      }
    });
    this.longWakeMessageTimer = this.time.delayedCall(60_000, () => {
      if (!net.connected) {
        this.statusText?.setText('The server is still waking. Keep this page open — connection will continue automatically.');
      }
    });
  }

  private clearWakeStatusTimers(): void {
    this.wakeMessageTimer?.remove(false);
    this.longWakeMessageTimer?.remove(false);
    this.wakeMessageTimer = undefined;
    this.longWakeMessageTimer = undefined;
  }

  private beginRoomRequestTimeout(): void {
    this.clearRoomRequestTimer();
    this.roomRequestPending = true;
    this.roomRequestTimer = this.time.delayedCall(70_000, () => {
      this.roomRequestPending = false;
      this.setInputsEnabled(true);
      this.setRoomButtonsEnabled(net.connected);
      this.statusText?.setText(net.connected
        ? 'The room request took too long. Please try again.'
        : 'Reconnecting to the free server — please wait…');
      net.connect();
    });
  }

  private clearRoomRequestTimer(): void {
    this.roomRequestTimer?.remove(false);
    this.roomRequestTimer = undefined;
    this.roomRequestPending = false;
  }

  private getName(): string {
    return (this.nameInput?.value ?? '').trim();
  }

  private setInputsEnabled(enabled: boolean): void {
    for (const input of [this.nameInput, this.roomInput]) {
      if (!input) continue;
      input.disabled = !enabled;
      input.readOnly = !enabled;
      input.tabIndex = enabled ? 0 : -1;
    }
  }

  private prepareForRoomRequest(): void {
    this.nameInput?.blur();
    this.roomInput?.blur();
    blurNativeTextEntry();
    this.setInputsEnabled(false);
    this.setRoomButtonsEnabled(false);
  }

  private hostGame(): void {
    const name = this.getName();
    if (name.length < 2) {
      this.showToast('Please enter a name with at least 2 characters.', COLORS.red);
      return;
    }
    if (!net.connected) {
      this.setRoomButtonsEnabled(false);
      this.statusText?.setText('Free server is waking up — this can take up to 60 seconds. Please wait…');
      net.connect();
      return;
    }
    this.prepareForRoomRequest();
    if (net.hostRoom(name)) {
      this.beginRoomRequestTimeout();
      this.statusText?.setText('Creating your classroom room…');
    }
  }

  private joinGame(): void {
    const name = this.getName();
    const code = (this.roomInput?.value ?? '').replace(/\D/g, '').slice(0, 5);
    if (this.roomInput) this.roomInput.value = code;
    if (name.length < 2) {
      this.showToast('Please enter a name with at least 2 characters.', COLORS.red);
      return;
    }
    if (!/^\d{5}$/.test(code)) {
      this.showToast('Room codes must contain exactly 5 digits.', COLORS.red);
      return;
    }
    if (!net.connected) {
      this.setRoomButtonsEnabled(false);
      this.statusText?.setText('Free server is waking up — this can take up to 60 seconds. Please wait…');
      net.connect();
      return;
    }
    this.prepareForRoomRequest();
    if (net.joinRoom(name, code)) {
      this.beginRoomRequestTimeout();
      this.statusText?.setText('Joining the room…');
    }
  }
}
