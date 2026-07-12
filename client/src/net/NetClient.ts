import Phaser from 'phaser';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../types';

type SessionRecord = { roomCode: string; playerId: string; sessionToken: string };
type FreshRoomRequest = Extract<ClientMessage, { type: 'host_room' | 'join_room' }>;

const CONNECT_ATTEMPT_TIMEOUT_MS = 70_000;
const RECONNECT_DELAY_MS = 2_000;

class NetClient extends Phaser.Events.EventEmitter {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private connectTimeout: number | null = null;
  private deliberateClose = false;
  private session: SessionRecord | null = null;
  private pendingFreshRoomRequest: FreshRoomRequest | null = null;
  private pendingResumeRequestId = '';
  private wakeStartedAt = 0;
  private healthProbe: Promise<void> | null = null;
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

  private getSocketUrl(): string {
    const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
    if (configured) return configured;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return `${protocol}//${host}:2567`;
  }

  private getHealthUrl(): string {
    const url = new URL(this.getSocketUrl());
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    url.pathname = '/';
    url.search = '';
    url.hash = '';
    return url.toString();
  }

  private probeServerHealth(): void {
    if (this.healthProbe) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), CONNECT_ATTEMPT_TIMEOUT_MS);
    this.healthProbe = fetch(this.getHealthUrl(), {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    })
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timeout);
        this.healthProbe = null;
      });
  }

  connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) return;

    this.deliberateClose = false;
    if (!this.wakeStartedAt) this.wakeStartedAt = Date.now();
    this.emit('connection_progress', Date.now() - this.wakeStartedAt);
    this.probeServerHealth();

    const socket = new WebSocket(this.getSocketUrl());
    this.socket = socket;

    if (this.connectTimeout !== null) window.clearTimeout(this.connectTimeout);
    this.connectTimeout = window.setTimeout(() => {
      if (this.socket !== socket || socket.readyState !== WebSocket.CONNECTING) return;
      try { socket.close(); } catch { /* browser will finish timing out */ }
    }, CONNECT_ATTEMPT_TIMEOUT_MS);

    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      if (this.connectTimeout !== null) window.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
      this.connected = true;
      this.wakeStartedAt = 0;
      this.emit('connection', true);

      // A host/join request survives a brief socket drop. The server treats the
      // requestId idempotently, so replaying it cannot create a second room or
      // duplicate player. Otherwise, restore the current session as normal.
      if (this.pendingFreshRoomRequest) {
        this.send(this.pendingFreshRoomRequest);
      } else if (this.session) {
        this.pendingResumeRequestId = this.createRequestId();
        this.send({ type: 'resume', ...this.session, requestId: this.pendingResumeRequestId });
      }
    });

    socket.addEventListener('message', (event) => {
      if (this.socket !== socket) return;
      let msg: ServerMessage;
      try { msg = JSON.parse(String(event.data)) as ServerMessage; } catch { return; }
      this.handle(msg);
    });

    socket.addEventListener('close', () => {
      // A delayed close from a replaced WebSocket must not disconnect the new
      // active socket or start a second reconnect loop.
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

  private syncClock(serverNow: number): void {
    this.clockOffsetMs = serverNow - Date.now();
  }

  private isExpectedResponse(requestId?: string): boolean {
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
      // A single WebSocket must never be allowed to change rooms because an old
      // room broadcasts a late snapshot. Accept only the room/player confirmed
      // by the latest welcome message.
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
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.emit('server_error', 'The free game server is still waking up. Please wait — this can take up to 60 seconds.');
      this.connect();
      return false;
    }
    this.socket.send(JSON.stringify(message));
    return true;
  }

  hostRoom(name: string): boolean {
    this.clearSession();
    const request: FreshRoomRequest = {
      type: 'host_room',
      name,
      requestId: this.createRequestId()
    };
    this.pendingFreshRoomRequest = request;
    return this.send(request);
  }

  joinRoom(name: string, roomCode: string): boolean {
    const normalisedCode = String(roomCode ?? '').replace(/\D/g, '').slice(0, 5);
    this.clearSession();
    const request: FreshRoomRequest = {
      type: 'join_room',
      name,
      roomCode: normalisedCode,
      requestId: this.createRequestId()
    };
    this.pendingFreshRoomRequest = request;
    return this.send(request);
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
