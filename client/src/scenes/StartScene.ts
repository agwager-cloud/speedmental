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
  private progressTrack?: Phaser.GameObjects.Rectangle;
  private progressFill?: Phaser.GameObjects.Rectangle;
  private elapsedText?: Phaser.GameObjects.Text;
  private hostButton?: Phaser.GameObjects.Container;
  private joinButton?: Phaser.GameObjects.Container;
  private roomRequestTimer?: Phaser.Time.TimerEvent;
  private wakeMessageTimer?: Phaser.Time.TimerEvent;
  private longWakeMessageTimer?: Phaser.Time.TimerEvent;
  private roomRequestPending = false;
  private roomRequestStartedAt = 0;
  private welcomeReceivedAt = 0;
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
    // Phaser reuses scene instances. Reset transient connection state every time
    // the teacher returns to the Start scene.
    this.roomRequestPending = false;
    this.roomRequestStartedAt = 0;
    this.welcomeReceivedAt = 0;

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

    addPanel(this, 694, 586, 370, 112, 0.82);
    this.statusText = this.add.text(694, 554,
      'Enter your name, then press Host or Join. A sleeping free server may take 60–100 seconds.', {
        fontFamily: 'Arial', fontSize: '16px', color: '#e8f3ff', align: 'center',
        wordWrap: { width: 340 }, lineSpacing: 2
      }).setOrigin(0.5);
    this.progressTrack = this.add.rectangle(529, 600, 330, 12, 0x06133d, 0.95)
      .setOrigin(0, 0.5).setStrokeStyle(2, 0x8fb5ff, 0.8);
    this.progressFill = this.add.rectangle(529, 600, 1, 8, COLORS.cyan, 1).setOrigin(0, 0.5);
    this.elapsedText = this.add.text(694, 624, 'Ready for classroom connection', {
      fontFamily: 'Arial Black', fontSize: '14px', color: '#ffd84d', align: 'center'
    }).setOrigin(0.5);

    this.setRoomButtonsEnabled(true);
    this.updateConnectionProgress(0, false);

    const onConnection = (connected: boolean) => {
      if (connected) {
        this.clearWakeStatusTimers();
        if (this.roomRequestPending) {
          this.statusText?.setText('Server awake — creating or joining your classroom…');
          this.updateConnectionProgress(this.getRoomRequestElapsed(), true);
        } else {
          this.statusText?.setText('Server ready — enter your name and choose Host or Join.');
          this.updateConnectionProgress(0, false);
        }
      } else if (this.roomRequestPending) {
        this.statusText?.setText('Connecting to the classroom server…');
      } else {
        this.statusText?.setText('Server may be asleep. Press Host or Join and keep this page open.');
      }
      this.setRoomButtonsEnabled(!this.roomRequestPending);
    };

    const onConnectionProgress = (_elapsedMs: number) => {
      if (!this.roomRequestPending) return;
      this.updateConnectionProgress(this.getRoomRequestElapsed(), true);
    };

    const onWelcome = () => {
      if (!this.roomRequestPending) {
        this.statusText?.setText('Restoring your previous classroom…');
        return;
      }
      // Keep a separate 20-second guard for the first authoritative room state.
      // A slow first snapshot must not leave the Start scene stuck indefinitely.
      this.welcomeReceivedAt = Date.now();
      this.statusText?.setText('Classroom connected — loading the lobby…');
      this.progressFill?.setDisplaySize(330, 8).setAlpha(1);
      this.elapsedText?.setText('Connected • loading classroom');
    };

    const onError = (message: string) => {
      this.clearRoomRequestTimer();
      this.restoreStartControls();
      this.statusText?.setText(message);
      this.updateConnectionProgress(0, false);
      this.showToast(message, COLORS.red, 3600);
    };

    const onState = (state: import('../types').RoomSnapshot) => {
      if (net.playerId) this.routeForPhase(state);
    };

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
        button.disableInteractive().setAlpha(0.62);
      }
    }
  }

  private setButtonLabels(hostLabel: string, joinLabel: string): void {
    const hostText = this.hostButton?.getData('labelText') as Phaser.GameObjects.Text | undefined;
    const joinText = this.joinButton?.getData('labelText') as Phaser.GameObjects.Text | undefined;
    hostText?.setText(hostLabel);
    joinText?.setText(joinLabel);
  }

  private setInputOverlayVisible(visible: boolean): void {
    if (!this.inputOverlay) return;
    this.inputOverlay.style.visibility = visible ? 'visible' : 'hidden';
  }

  private scheduleWakeStatusMessages(): void {
    this.clearWakeStatusTimers();
    if (net.connected || this.roomRequestPending) return;
    this.wakeMessageTimer = this.time.delayedCall(3_000, () => {
      if (!net.connected && !this.roomRequestPending) {
        this.statusText?.setText('The free server may be asleep. Press Host or Join; connection will retry automatically.');
      }
    });
    this.longWakeMessageTimer = this.time.delayedCall(60_000, () => {
      if (!net.connected && !this.roomRequestPending) {
        this.statusText?.setText('The server is still waking. You can press Host or Join and leave this page open.');
      }
    });
  }

  private clearWakeStatusTimers(): void {
    this.wakeMessageTimer?.remove(false);
    this.longWakeMessageTimer?.remove(false);
    this.wakeMessageTimer = undefined;
    this.longWakeMessageTimer = undefined;
  }

  private getRoomRequestElapsed(): number {
    return this.roomRequestStartedAt ? Date.now() - this.roomRequestStartedAt : 0;
  }

  private updateConnectionProgress(elapsedMs: number, active: boolean): void {
    const clamped = Math.max(0, Math.min(100_000, elapsedMs));
    const width = active ? Math.max(8, 330 * (clamped / 100_000)) : 0;
    this.progressFill?.setDisplaySize(width, 8).setAlpha(active ? 1 : 0.35);
    this.progressTrack?.setAlpha(active ? 1 : 0.55);

    if (!active) {
      this.elapsedText?.setText(net.connected ? 'Server ready' : 'Ready for classroom connection');
      return;
    }

    const seconds = Math.floor(clamped / 1000);
    this.elapsedText?.setText(`${seconds}s elapsed • free servers can take 60–100 seconds`);

    if (!net.connected) {
      if (seconds < 15) {
        this.statusText?.setText('Contacting the classroom server…');
      } else if (seconds < 60) {
        this.statusText?.setText('Waking the free classroom server. Keep this page open…');
      } else if (seconds < 90) {
        this.statusText?.setText('The server is still starting. This wait is normal on the free plan…');
      } else {
        this.statusText?.setText('Final connection checks — please keep this page open…');
      }
    }
  }

  private beginRoomRequestTimeout(): void {
    this.clearRoomRequestTimer(false);
    this.roomRequestPending = true;
    this.roomRequestStartedAt = Date.now();
    this.welcomeReceivedAt = 0;
    this.roomRequestTimer = this.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => {
        const elapsed = this.getRoomRequestElapsed();

        if (this.welcomeReceivedAt) {
          this.progressFill?.setDisplaySize(330, 8).setAlpha(1);
          this.elapsedText?.setText('Connected • loading classroom');
          if (Date.now() - this.welcomeReceivedAt < 20_000) return;

          this.clearRoomRequestTimer();
          this.restoreStartControls();
          this.statusText?.setText('The server connected, but the classroom did not finish loading. Press Host or Join once more.');
          this.showToast('The classroom did not finish loading. The buttons are ready to try again.', COLORS.red, 4200);
          return;
        }

        this.updateConnectionProgress(elapsed, true);
        if (elapsed < 100_000) return;

        net.cancelPendingRoomRequest();
        this.clearRoomRequestTimer();
        this.restoreStartControls();
        this.updateConnectionProgress(100_000, true);
        this.statusText?.setText(
          'Could not connect after 100 seconds. Try again. If InPrivate works, ask IT to allow speedmental.onrender.com and secure WebSockets.'
        );
        this.showToast('Connection timed out. The Host and Join buttons are ready to try again.', COLORS.red, 4200);
      }
    });
  }

  private clearRoomRequestTimer(resetPending = true): void {
    this.roomRequestTimer?.remove(false);
    this.roomRequestTimer = undefined;
    if (resetPending) {
      this.roomRequestPending = false;
      this.roomRequestStartedAt = 0;
      this.welcomeReceivedAt = 0;
    }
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
    this.setInputOverlayVisible(false);
    this.setRoomButtonsEnabled(false);
    this.setButtonLabels('PLEASE WAIT…', 'PLEASE WAIT…');
    this.clearWakeStatusTimers();
  }

  private restoreStartControls(): void {
    this.setInputsEnabled(true);
    this.setInputOverlayVisible(true);
    this.setButtonLabels('HOST GAME', 'JOIN GAME');
    this.setRoomButtonsEnabled(true);
  }

  private hostGame(): void {
    const name = this.getName();
    if (name.length < 2) {
      this.showToast('Please enter a name with at least 2 characters.', COLORS.red);
      return;
    }

    this.prepareForRoomRequest();
    this.beginRoomRequestTimeout();
    this.statusText?.setText(net.connected
      ? 'Creating your classroom room…'
      : 'Connecting to the classroom server…');
    this.updateConnectionProgress(0, true);
    net.hostRoom(name);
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

    this.prepareForRoomRequest();
    this.beginRoomRequestTimeout();
    this.statusText?.setText(net.connected
      ? 'Joining the classroom…'
      : 'Connecting to the classroom server…');
    this.updateConnectionProgress(0, true);
    net.joinRoom(name, code);
  }

}
