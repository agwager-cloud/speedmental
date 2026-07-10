import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type { ClientMessage, GameSettings, Player, Question, Room } from './types.js';

const PORT = Number(process.env.PORT ?? 2567);
const rooms = new Map<string, Room>();
const socketPlayer = new Map<WebSocket, { roomCode: string; playerId: string }>();
const operations = ['Addition', 'Subtraction', 'Multiplication', 'Division'];

const httpServer = createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify({ ok: true, game: 'Speed Mental', rooms: rooms.size, now: Date.now() }));
});
const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  send(ws, { type: 'state_hint', message: 'connected', serverNow: Date.now() });
  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try { msg = JSON.parse(String(raw)) as ClientMessage; } catch { return; }
    handleMessage(ws, msg);
  });
  ws.on('close', () => handleDisconnect(ws));
});

function handleMessage(ws: WebSocket, msg: ClientMessage): void {
  if (msg.type === 'host_room') return hostRoom(ws, msg.name);
  if (msg.type === 'join_room') return joinRoom(ws, msg.name, msg.roomCode);
  if (msg.type === 'resume') return resume(ws, msg.roomCode, msg.playerId, msg.sessionToken);

  const ctx = socketPlayer.get(ws);
  if (!ctx) return error(ws, 'You are not currently inside a room.');
  const room = rooms.get(ctx.roomCode);
  const player = room?.players.get(ctx.playerId);
  if (!room || !player) return error(ws, 'Your room session is no longer available.');

  if (msg.type === 'request_state') return sendSnapshot(room, player);
  if (msg.type === 'attempt') return handleAttempt(room, player, msg.input);
  if (msg.type === 'update_settings') {
    if (!player.isHost || room.phase !== 'lobby') return;
    room.settings = sanitiseSettings(msg.settings);
    return broadcastState(room);
  }
  if (msg.type === 'start_game') {
    if (!player.isHost || room.phase !== 'lobby') return;
    return resetAndStart(room);
  }
  if (msg.type === 'next_round') {
    if (!player.isHost || room.phase !== 'roundResults') return;
    if (room.roundIndex >= 3) return finishGame(room);
    room.roundIndex += 1;
    return startRound(room);
  }
  if (msg.type === 'play_again') {
    if (!player.isHost || room.phase !== 'finalResults') return;
    return resetAndStart(room);
  }
  if (msg.type === 'return_lobby') {
    if (!player.isHost) return;
    resetToLobby(room);
    return broadcastState(room);
  }
  if (msg.type === 'close_room') {
    if (!player.isHost) return;
    return closeRoom(room);
  }
  if (msg.type === 'kick_player') {
    if (!player.isHost) return;
    const target = room.players.get(msg.playerId);
    if (!target || target.isHost) return;
    if (target.socket && target.socket.readyState === WebSocket.OPEN) {
      send(target.socket, { type: 'kicked', message: 'The host removed you from the room.' });
      socketPlayer.delete(target.socket);
      target.socket.close();
    }
    room.players.delete(target.id);
    return broadcastState(room);
  }
}

function hostRoom(ws: WebSocket, rawName: string): void {
  const name = sanitiseName(rawName);
  if (!name) return error(ws, 'Please enter a valid name.');
  const code = makeRoomCode();
  const room: Room = {
    code,
    phase: 'lobby',
    roundIndex: 0,
    settings: {
      durationSeconds: 60,
      difficulty: 'standard',
      multiplicationMax: 10,
      allowNegatives: false
    },
    players: new Map(),
    roundStartAt: null,
    roundEndAt: null,
    emptySince: null
  };
  rooms.set(code, room);
  const player = createPlayer(name, true, 0, ws, false);
  room.players.set(player.id, player);
  socketPlayer.set(ws, { roomCode: code, playerId: player.id });
  welcome(ws, player, room);
  broadcastState(room);
}

function joinRoom(ws: WebSocket, rawName: string, roomCode: string): void {
  const room = rooms.get(roomCode);
  if (!room) return error(ws, 'Room not found. Check the 5-digit code.');
  if (room.players.size >= 40) return error(ws, 'This room is full.');
  if (room.phase === 'finalResults') return error(ws, 'This game has finished. Ask the host to return to the lobby.');

  const name = sanitiseName(rawName);
  if (!name) return error(ws, 'Please enter a valid name.');
  if ([...room.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return error(ws, 'That name is already being used in this room.');
  }

  const waitingForNextRound = room.phase !== 'lobby';
  const player = createPlayer(name, false, room.players.size, ws, waitingForNextRound);
  room.players.set(player.id, player);
  socketPlayer.set(ws, { roomCode, playerId: player.id });
  welcome(ws, player, room);
  broadcastState(room);
}

function resume(ws: WebSocket, roomCode: string, playerId: string, sessionToken: string): void {
  const room = rooms.get(roomCode);
  const player = room?.players.get(playerId);
  if (!room || !player || player.sessionToken !== sessionToken) return error(ws, 'Resume session was not found.');
  player.socket = ws;
  player.connected = true;
  room.emptySince = null;
  socketPlayer.set(ws, { roomCode, playerId });
  welcome(ws, player, room);
  broadcastState(room);
}

function createPlayer(
  name: string,
  isHost: boolean,
  colorIndex: number,
  socket: WebSocket,
  waitingForNextRound: boolean
): Player {
  return {
    id: randomUUID(),
    sessionToken: randomBytes(18).toString('hex'),
    name,
    isHost,
    connected: true,
    colorIndex: colorIndex % 10,
    roundScore: 0,
    totalScore: 0,
    roundScores: [],
    question: null,
    lastQuestionText: '',
    socket,
    joinedAt: Date.now(),
    waitingForNextRound
  };
}

function handleAttempt(room: Room, player: Player, rawInput: string): void {
  if (
    room.phase !== 'playing' ||
    player.waitingForNextRound ||
    !player.question ||
    !room.roundEndAt ||
    Date.now() >= room.roundEndAt
  ) return;

  const raw = String(rawInput ?? '').trim().replaceAll('−', '-');
  const answer = player.question.answer;

  // Inputs must be either digits or a single leading minus sign. A minus sign
  // entered after a digit (for example "4-") is deliberately rejected so the
  // keypad teaches the correct order for negative answers.
  if (!raw || raw.length > 7 || !/^-?\d*$/.test(raw)) {
    return sendInputResult(player, 'incorrect', raw);
  }

  if (raw === answer) {
    player.roundScore += 1;
    player.totalScore += 1;
    player.question = createQuestion(room, player);
    if (player.socket) send(player.socket, {
      type: 'input_result',
      status: 'correct',
      input: raw,
      roundScore: player.roundScore,
      totalScore: player.totalScore,
      question: questionView(player.question),
      serverNow: Date.now()
    });
    broadcastState(room);
    return;
  }

  if (raw === '-') {
    return sendInputResult(player, answer.startsWith('-') ? 'prefix' : 'incorrect', raw);
  }

  if (answer.startsWith(raw)) return sendInputResult(player, 'prefix', raw);
  return sendInputResult(player, 'incorrect', raw);
}

function sendInputResult(player: Player, status: 'prefix' | 'incorrect', input: string): void {
  if (!player.socket) return;
  send(player.socket, {
    type: 'input_result',
    status,
    input,
    roundScore: player.roundScore,
    totalScore: player.totalScore,
    serverNow: Date.now()
  });
}

function resetAndStart(room: Room): void {
  room.roundIndex = 0;
  for (const p of room.players.values()) {
    p.roundScore = 0;
    p.totalScore = 0;
    p.roundScores = [];
    p.question = null;
    p.lastQuestionText = '';
    p.waitingForNextRound = false;
  }
  startRound(room);
}

function startRound(room: Room): void {
  room.phase = 'countdown';
  room.roundStartAt = Date.now() + 4000;
  room.roundEndAt = room.roundStartAt + room.settings.durationSeconds * 1000;
  for (const p of room.players.values()) {
    p.roundScore = 0;
    p.waitingForNextRound = false;
    p.question = createQuestion(room, p);
  }
  broadcastState(room);
}

function finishRound(room: Room): void {
  if (room.phase !== 'playing') return;
  room.phase = 'roundResults';
  room.roundStartAt = null;
  room.roundEndAt = null;
  for (const p of room.players.values()) {
    p.roundScores[room.roundIndex] = p.waitingForNextRound ? 0 : p.roundScore;
    p.question = null;
  }
  broadcastState(room);
}

function finishGame(room: Room): void {
  room.phase = 'finalResults';
  room.roundStartAt = null;
  room.roundEndAt = null;
  broadcastState(room);
}

function resetToLobby(room: Room): void {
  room.phase = 'lobby';
  room.roundIndex = 0;
  room.roundStartAt = null;
  room.roundEndAt = null;
  for (const p of room.players.values()) {
    p.roundScore = 0;
    p.totalScore = 0;
    p.roundScores = [];
    p.question = null;
    p.lastQuestionText = '';
    p.waitingForNextRound = false;
  }
}

function closeRoom(room: Room): void {
  for (const player of room.players.values()) {
    const socket = player.socket;
    if (socket?.readyState === WebSocket.OPEN) {
      send(socket, {
        type: 'kicked',
        message: 'The host started over. The room has been closed.'
      });
      socketPlayer.delete(socket);
    }
    player.connected = false;
    player.socket = null;
  }
  rooms.delete(room.code);
}

function createQuestion(room: Room, player: Player): Question {
  let a = 0;
  let b = 0;
  let answer = 0;
  let symbol = '+';
  const diff = room.settings.difficulty;
  const maxTable = room.settings.multiplicationMax;
  const round = room.roundIndex;
  const allowNegatives = room.settings.allowNegatives;
  const useNegativeQuestion = allowNegatives && Math.random() < 0.45;
  const foundationTables = [2, 5, 10];

  for (let tries = 0; tries < 12; tries += 1) {
    if (round === 0) {
      symbol = '+';
      const limit = diff === 'foundation' ? 5 : diff === 'standard' ? 10 : 60;
      const minimum = diff === 'challenge' ? 5 : 0;
      a = rand(minimum, limit);
      b = rand(minimum, limit);

      if (useNegativeQuestion) {
        if (Math.random() < 0.5) a = -rand(1, limit);
        else b = -rand(1, limit);
      }
      answer = a + b;
    } else if (round === 1) {
      symbol = '−';
      const limit = diff === 'foundation' ? 10 : diff === 'standard' ? 20 : 120;
      if (allowNegatives) {
        // Independent values allow examples such as 3 − 7 = −4.
        a = rand(0, limit);
        b = rand(0, limit);
      } else {
        // Positive-only mode never produces a negative answer.
        a = rand(0, limit);
        b = rand(0, a);
      }
      answer = a - b;
    } else if (round === 2) {
      symbol = '×';
      if (diff === 'foundation') {
        a = foundationTables[rand(0, foundationTables.length - 1)];
        b = rand(useNegativeQuestion ? 1 : 0, 10);
      } else if (diff === 'standard') {
        a = rand(useNegativeQuestion ? 1 : 0, maxTable);
        b = rand(useNegativeQuestion ? 1 : 0, maxTable);
      } else {
        a = rand(2, maxTable);
        b = rand(2, maxTable);
      }
      if (useNegativeQuestion) {
        if (Math.random() < 0.5) a = -Math.abs(a);
        else b = -Math.abs(b);
      }
      answer = a * b;
    } else {
      symbol = '÷';
      let quotient = 0;
      if (diff === 'foundation') {
        b = foundationTables[rand(0, foundationTables.length - 1)];
        quotient = rand(useNegativeQuestion ? 1 : 0, 10);
      } else if (diff === 'standard') {
        b = rand(1, maxTable);
        quotient = rand(useNegativeQuestion ? 1 : 0, maxTable);
      } else {
        b = rand(1, maxTable);
        quotient = rand(2, maxTable);
      }
      if (useNegativeQuestion) quotient = -Math.abs(quotient);
      a = b * quotient;
      answer = quotient;
    }

    const questionText = `${formatNumber(a)} ${symbol} ${formatNumber(b)} =`;
    if (questionText !== player.lastQuestionText) {
      player.lastQuestionText = questionText;
      return { id: randomUUID(), text: questionText, answer: String(answer) };
    }
  }

  const questionText = `${formatNumber(a)} ${symbol} ${formatNumber(b)} =`;
  return { id: randomUUID(), text: questionText, answer: String(answer) };
}

function formatNumber(value: number): string {
  return value < 0 ? `−${Math.abs(value)}` : String(value);
}

function questionView(q: Question | null): { id: string; text: string; answerLength: number } | null {
  return q ? { id: q.id, text: q.text, answerLength: q.answer.length } : null;
}

function broadcastState(room: Room): void {
  for (const p of room.players.values()) {
    if (p.socket?.readyState === WebSocket.OPEN) sendSnapshot(room, p);
  }
}

function sendSnapshot(room: Room, player: Player): void {
  if (!player.socket || player.socket.readyState !== WebSocket.OPEN) return;
  const players = [...room.players.values()]
    .map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      connected: p.connected,
      colorIndex: p.colorIndex,
      roundScore: p.roundScore,
      totalScore: p.totalScore,
      roundScores: p.roundScores,
      waitingForNextRound: p.waitingForNextRound
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  send(player.socket, {
    type: 'state',
    state: {
      roomCode: room.code,
      phase: room.phase,
      roundIndex: room.roundIndex,
      operationName: operations[room.roundIndex] ?? 'Complete',
      settings: room.settings,
      players,
      roundStartAt: room.roundStartAt,
      roundEndAt: room.roundEndAt,
      serverNow: Date.now(),
      question: player.waitingForNextRound ? null : questionView(player.question)
    }
  });
}

function handleDisconnect(ws: WebSocket): void {
  const ctx = socketPlayer.get(ws);
  socketPlayer.delete(ws);
  if (!ctx) return;
  const room = rooms.get(ctx.roomCode);
  const player = room?.players.get(ctx.playerId);
  if (!room || !player) return;
  player.connected = false;
  player.socket = null;
  const connected = [...room.players.values()].filter((p) => p.connected);
  if (player.isHost && connected.length > 0) {
    player.isHost = false;
    connected.sort((a, b) => a.joinedAt - b.joinedAt)[0].isHost = true;
  }
  if (connected.length === 0) room.emptySince = Date.now();
  broadcastState(room);
}

function welcome(ws: WebSocket, player: Player, room: Room): void {
  send(ws, {
    type: 'welcome',
    playerId: player.id,
    sessionToken: player.sessionToken,
    roomCode: room.code,
    isHost: player.isHost,
    serverNow: Date.now()
  });
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function error(ws: WebSocket, message: string): void { send(ws, { type: 'error', message }); }
function rand(min: number, max: number): number { return Math.floor(Math.random() * (max - min + 1)) + min; }
function sanitiseName(value: string): string {
  const cleaned = String(value ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return cleaned.length >= 2 ? cleaned : '';
}
function sanitiseSettings(value: GameSettings): GameSettings {
  const durationSeconds = [30, 45, 60, 90].includes(Number(value.durationSeconds))
    ? Number(value.durationSeconds)
    : 60;
  const difficulty = ['foundation', 'standard', 'challenge'].includes(value.difficulty)
    ? value.difficulty
    : 'standard';
  const multiplicationMax = value.multiplicationMax === 10 ? 10 : 12;
  const allowNegatives = value.allowNegatives === true;
  return { durationSeconds, difficulty, multiplicationMax, allowNegatives };
}
function makeRoomCode(): string {
  let code = '';
  do { code = String(rand(10000, 99999)); } while (rooms.has(code));
  return code;
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.phase === 'countdown' && room.roundStartAt && now >= room.roundStartAt) {
      room.phase = 'playing';
      broadcastState(room);
    }
    if (room.phase === 'playing' && room.roundEndAt && now >= room.roundEndAt) finishRound(room);
    if (room.emptySince && now - room.emptySince > 10 * 60 * 1000) rooms.delete(room.code);
  }
}, 250);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Speed Mental server listening on http://0.0.0.0:${PORT}`);
});
