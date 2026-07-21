import Phaser from 'phaser';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../types';

type SessionRecord = { roomCode: string; playerId: string; sessionToken: string };
type FreshRoomRequest = Extract<ClientMessage, { type: 'host_room' | 'join_room' }>;

const DEFAULT_PRODUCTION_SOCKET_URL = 'wss://speedmental.onrender.com';
const SOCKET_ATTEMPT_TIMEOUT_MS = 15_000;
const STATUS_PROBE_TIMEOUT_MS = 4_000;
const RECONNECT_DELAY_MS = 2_500;

class NetClient extends Phaser.Events.EventEmitter {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private connectTimeout: number | null = null;
  private deliberateClose = false;
  private session: SessionRecord | null = null;
  private pendingFreshRoomRequest: FreshRoomRequest | null = null;
  private pendingResumeRequestId = '';
  private ignoredRequestIds = new Set<string>();
  private wakeStartedAt = 0;
  private statusProbe: Promise<void> | null = null;
  private statusProbeIndex = 0;
  public snapshot: RoomSnapshot | null = null;
  public playerId = '';
  public roomCode = '';
  public isHost = false;
  public connected = false;
  public clockOffsetMs = 0;

  constructor() {
    super();
    const stored = sessionStorage.getItem('speedmental_session');
    if (stored) {
      try { this.session = JSON.parse(stored) as SessionRecord; } catch { this.session = null; }
    }
  }

  private createRequestId(): string {
    try {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch { /* fallback below */ }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }

  private isLocalHostname(hostname: string): boolean {
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') return true;
    if (hostname.endsWith('.local')) return true;
    if (/^10\./.test(hostname) || /^192\.168\./.test(hostname)) return true;
    const match = hostname.match(/^172\.(\d+)\./);
    return Boolean(match && Number(match[1]) >= 16 && Number(match[1]) <= 31);
  }

  private normaliseSocketUrl(value: string): string {
    const trimmed = value.trim().replace(/\/$/, '');
    if (trimmed.startsWith('https://')) return `wss://${trimmed.slice('https://'.length)}`;
    if (trimmed.startsWith('http://')) return `ws://${trimmed.slice('http://'.length)}`;
    return trimmed;
  }

  private getSocketUrl(): string {
    const configured = String(import.meta.env.VITE_SERVER_URL ?? '').trim();
    if (configured) return this.normaliseSocketUrl(configured);

    const host = window.location.hostname || 'localhost';
    if (this.isLocalHostname(host)) {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${host}:2567`;
    }

    // Never fall back to the itch.io iframe hostname. A production build made
    // without .env.production must still connect to the real Render server.
    return DEFAULT_PRODUCTION_SOCKET_URL;
  }

  private getStatusUrls(): string[] {
    const base = new URL(this.getSocketUrl());
    base.protocol = base.protocol === 'wss:' ? 'https:' : 'http:';
    base.search = '';
    base.hash = '';

    const status = new URL(base.toString());
    status.pathname = '/api/status';
    const root = new URL(base.toString());
    root.pathname = '/';
    return [status.toString(), root.toString()];
  }

  /**
   * Best-effort only. Some school browser extensions block background fetches
   * even while allowing the secure WebSocket. A failed probe must therefore
   * never prevent or delay the real classroom connection.
   */
  private probeServerStatus(): void {
    if (this.statusProbe) return;
    const urls = this.getStatusUrls();
    const url = urls[this.statusProbeIndex % urls.length];
    this.statusProbeIndex += 1;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), STATUS_PROBE_TIMEOUT_MS);
    this.statusProbe = fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    })
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timeout);
        this.statusProbe = null;
      });
  }

  connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) return;

    this.deliberateClose = false;
    if (!this.wakeStartedAt) this.wakeStartedAt = Date.now();
    this.emit('connection_progress', Date.now() - this.wakeStartedAt);
    this.probeServerStatus();

    const socket = new WebSocket(this.getSocketUrl());
    this.socket = socket;

    if (this.connectTimeout !== null) window.clearTimeout(this.connectTimeout);
    this.connectTimeout = window.setTimeout(() => {
      if (this.socket !== socket || socket.readyState !== WebSocket.CONNECTING) return;
      try { socket.close(); } catch { /* browser will complete the failed attempt */ }
    }, SOCKET_ATTEMPT_TIMEOUT_MS);

    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      if (this.connectTimeout !== null) window.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
      this.connected = true;
      this.wakeStartedAt = 0;
      this.emit('connection', true);

      // Host/join requests are replayed with the same requestId. The server
      // handles them idempotently, so a reconnect cannot create a second room or
      // duplicate player.
      if (this.pendingFreshRoomRequest) {
        this.sendOpenSocket(this.pendingFreshRoomRequest);
      } else if (this.session) {
        this.pendingResumeRequestId = this.createRequestId();
        this.sendOpenSocket({ type: 'resume', ...this.session, requestId: this.pendingResumeRequestId });
      }
    });

    socket.addEventListener('message', (event) => {
      if (this.socket !== socket) return;
      let msg: ServerMessage;
      try { msg = JSON.parse(String(event.data)) as ServerMessage; } catch { return; }
      this.handle(msg);
    });

    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      if (this.connectTimeout !== null) window.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
      this.socket = null;
      this.connected = false;
      this.pendingResumeRequestId = '';
      this.emit('connection', false);
      if (!this.deliberateClose) this.scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      if (this.socket === socket) this.emit('connection_error');
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.emit('connection_progress', this.wakeStartedAt ? Date.now() - this.wakeStartedAt : 0);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, RECONNECT_DELAY_MS);
  }

  private sendOpenSocket(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    try {
      this.socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private syncClock(serverNow: number): void {
    this.clockOffsetMs = serverNow - Date.now();
  }

  private isExpectedResponse(requestId?: string): boolean {
    if (requestId && this.ignoredRequestIds.has(requestId)) return false;
    if (this.pendingFreshRoomRequest) {
      return Boolean(requestId) && requestId === this.pendingFreshRoomRequest.requestId;
    }
    if (this.pendingResumeRequestId) {
      return !requestId || requestId === this.pendingResumeRequestId;
    }
    return true;
  }

  private handle(msg: ServerMessage): void {
    if ('serverNow' in msg) this.syncClock(msg.serverNow);

    if (msg.type === 'welcome') {
      if (!this.isExpectedResponse(msg.requestId)) return;

      if (
        this.pendingFreshRoomRequest?.type === 'join_room'
        && msg.roomCode !== this.pendingFreshRoomRequest.roomCode
      ) return;

      this.pendingFreshRoomRequest = null;
      this.pendingResumeRequestId = '';
      this.playerId = msg.playerId;
      this.roomCode = msg.roomCode;
      this.isHost = msg.isHost;
      this.session = { roomCode: msg.roomCode, playerId: msg.playerId, sessionToken: msg.sessionToken };
      sessionStorage.setItem('speedmental_session', JSON.stringify(this.session));
      this.emit('welcome', msg);
      return;
    }

    if (msg.type === 'state') {
      if (!this.playerId || !this.roomCode) return;
      if (msg.state.roomCode !== this.roomCode) return;
      const me = msg.state.players.find((p) => p.id === this.playerId);
      if (!me) return;

      this.snapshot = msg.state;
      this.isHost = me.isHost;
      this.emit('state', msg.state);
      return;
    }

    if (msg.type === 'input_result') {
      this.emit('input_result', msg);
      return;
    }

    if (msg.type === 'kicked') {
      this.clearSession();
      this.emit('kicked', msg.message);
      return;
    }

    if (msg.type === 'error') {
      if (!this.isExpectedResponse(msg.requestId)) return;

      const wasFreshRequest = Boolean(
        this.pendingFreshRoomRequest
        && (!msg.requestId || msg.requestId === this.pendingFreshRoomRequest.requestId)
      );
      const resumeFailed = msg.message.toLowerCase().includes('resume session');

      if (wasFreshRequest) this.pendingFreshRoomRequest = null;
      if (!msg.requestId || msg.requestId === this.pendingResumeRequestId) this.pendingResumeRequestId = '';

      if (resumeFailed && !wasFreshRequest) {
        this.clearSession();
        this.emit('session_lost', msg.message);
      }
      this.emit('server_error', msg.message);
    }
  }

  now(): number { return Date.now() + this.clockOffsetMs; }

  send(message: ClientMessage): boolean {
    if (!this.sendOpenSocket(message)) {
      this.emit('server_error', 'The classroom server briefly disconnected. Reconnecting automatically…');
      this.connect();
      return false;
    }
    return true;
  }

  hostRoom(name: string): boolean {
    this.clearSession();
    this.pendingFreshRoomRequest = {
      type: 'host_room',
      name,
      requestId: this.createRequestId()
    };
    if (!this.sendOpenSocket(this.pendingFreshRoomRequest)) this.connect();
    return true;
  }

  joinRoom(name: string, roomCode: string): boolean {
    const normalisedCode = String(roomCode ?? '').replace(/\D/g, '').slice(0, 5);
    this.clearSession();
    this.pendingFreshRoomRequest = {
      type: 'join_room',
      name,
      roomCode: normalisedCode,
      requestId: this.createRequestId()
    };
    if (!this.sendOpenSocket(this.pendingFreshRoomRequest)) this.connect();
    return true;
  }

  cancelPendingRoomRequest(): void {
    const requestId = this.pendingFreshRoomRequest?.requestId;
    if (requestId) {
      this.ignoredRequestIds.add(requestId);
      // Keep this tiny and bounded; only the most recent classroom attempts need
      // protection from a delayed response.
      while (this.ignoredRequestIds.size > 8) {
        const oldest = this.ignoredRequestIds.values().next().value as string | undefined;
        if (!oldest) break;
        this.ignoredRequestIds.delete(oldest);
      }
    }
    this.pendingFreshRoomRequest = null;
  }

  clearSession(): void {
    this.session = null;
    this.pendingFreshRoomRequest = null;
    this.pendingResumeRequestId = '';
    this.snapshot = null;
    this.playerId = '';
    this.roomCode = '';
    this.isHost = false;
    sessionStorage.removeItem('speedmental_session');
  }
}

export const net = new NetClient();
