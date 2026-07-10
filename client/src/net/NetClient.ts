import Phaser from 'phaser';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../types';

type SessionRecord = { roomCode: string; playerId: string; sessionToken: string };

class NetClient extends Phaser.Events.EventEmitter {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private deliberateClose = false;
  private session: SessionRecord | null = null;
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

  private getSocketUrl(): string {
    const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
    if (configured) return configured;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return `${protocol}//${host}:2567`;
  }

  connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) return;
    this.deliberateClose = false;
    this.socket = new WebSocket(this.getSocketUrl());
    this.socket.addEventListener('open', () => {
      this.connected = true;
      this.emit('connection', true);
      if (this.session) this.send({ type: 'resume', ...this.session });
    });
    this.socket.addEventListener('message', (event) => {
      let msg: ServerMessage;
      try { msg = JSON.parse(String(event.data)) as ServerMessage; } catch { return; }
      this.handle(msg);
    });
    this.socket.addEventListener('close', () => {
      this.connected = false;
      this.emit('connection', false);
      if (!this.deliberateClose) this.scheduleReconnect();
    });
    this.socket.addEventListener('error', () => this.emit('connection_error'));
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 1500);
  }

  private syncClock(serverNow: number): void {
    this.clockOffsetMs = serverNow - Date.now();
  }

  private handle(msg: ServerMessage): void {
    if ('serverNow' in msg) this.syncClock(msg.serverNow);
    if (msg.type === 'welcome') {
      this.playerId = msg.playerId;
      this.roomCode = msg.roomCode;
      this.isHost = msg.isHost;
      this.session = { roomCode: msg.roomCode, playerId: msg.playerId, sessionToken: msg.sessionToken };
      sessionStorage.setItem('speedmental_session', JSON.stringify(this.session));
      this.emit('welcome', msg);
      return;
    }
    if (msg.type === 'state') {
      this.snapshot = msg.state;
      this.roomCode = msg.state.roomCode;
      const me = msg.state.players.find((p) => p.id === this.playerId);
      if (me) this.isHost = me.isHost;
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
      if (msg.message.toLowerCase().includes('resume')) this.clearSession();
      this.emit('server_error', msg.message);
    }
  }

  now(): number { return Date.now() + this.clockOffsetMs; }

  send(message: ClientMessage): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.emit('server_error', 'The game server is not connected yet. Please wait a moment and try again.');
      return;
    }
    this.socket.send(JSON.stringify(message));
  }

  hostRoom(name: string): void { this.session = null; sessionStorage.removeItem('speedmental_session'); this.send({ type: 'host_room', name }); }
  joinRoom(name: string, roomCode: string): void { this.session = null; sessionStorage.removeItem('speedmental_session'); this.send({ type: 'join_room', name, roomCode }); }
  clearSession(): void {
    this.session = null;
    this.snapshot = null;
    this.playerId = '';
    this.roomCode = '';
    this.isHost = false;
    sessionStorage.removeItem('speedmental_session');
  }
}

export const net = new NetClient();
