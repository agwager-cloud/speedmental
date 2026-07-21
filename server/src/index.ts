import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type { ClientMessage, GameSettings, Player, Question, Room, TestBotCount } from './types.js';

const ROUND_COUNTDOWN_MS = 3_600;
const GAME_TICK_MS = 50;

const PORT = Number(process.env.PORT ?? 2567);
const rooms = new Map<string, Room>();
const socketPlayer = new Map<WebSocket, { roomCode: string; playerId: string }>();
const roomRequestCache = new Map<string, { roomCode: string; playerId: string; expiresAt: number }>();
const operations = ['Addition', 'Subtraction', 'Multiplication', 'Division'];
const BOT_COUNTS: TestBotCount[] = [0, 5, 10, 20];
const HOST_RECONNECT_GRACE_MS = 20_000;
const ROOM_REQUEST_CACHE_MS = 3 * 60_000;
const BOT_NAMES = [
  'Bot Bolt', 'Bot Nova', 'Bot Dash', 'Bot Pixel', 'Bot Comet',
  'Bot Turbo', 'Bot Flash', 'Bot Rocket', 'Bot Zoom', 'Bot Spark',
  'Bot Drift', 'Bot Nitro', 'Bot Vortex', 'Bot Sonic', 'Bot Blaze',
  'Bot Orbit', 'Bot Racer', 'Bot Jet', 'Bot Swift', 'Bot Neon'
];
const BOT_PROFILES = [
  { minDelay: 1350, maxDelay: 2100, accuracy: 0.96 },
  { minDelay: 1750, maxDelay: 2700, accuracy: 0.94 },
  { minDelay: 2350, maxDelay: 3600, accuracy: 0.92 },
  { minDelay: 3150, maxDelay: 4700, accuracy: 0.89 },
  { minDelay: 4200, maxDelay: 6200, accuracy: 0.86 }
];

const httpServer = createServer((req, res) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store'
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    return res.end();
  }

  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...headers, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
  }

  if (pathname !== '/' && pathname !== '/api/status' && pathname !== '/health') {
    res.writeHead(404, { ...headers, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  }

  res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
  if (req.method === 'HEAD') return res.end();
  return res.end(JSON.stringify({
    ok: true,
    game: 'Speed Mental',
    status: 'ready',
    rooms: rooms.size,
    now: Date.now()
  }));
});
const wss = new WebSocketServer({ server: httpServer });
const socketAlive = new Map<WebSocket, boolean>();

wss.on('connection', (ws) => {
  socketAlive.set(ws, true);
  ws.on('pong', () => socketAlive.set(ws, true));
  send(ws, { type: 'state_hint', message: 'connected', serverNow: Date.now() });
  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try { msg = JSON.parse(String(raw)) as ClientMessage; } catch { return; }
    handleMessage(ws, msg);
  });
  ws.on('close', () => {
    socketAlive.delete(ws);
    handleDisconnect(ws);
  });
});

function handleMessage(ws: WebSocket, msg: ClientMessage): void {
  if (msg.type === 'host_room') return hostRoom(ws, msg.name, msg.requestId);
  if (msg.type === 'join_room') return joinRoom(ws, msg.name, msg.roomCode, msg.requestId);
  if (msg.type === 'resume') return resume(ws, msg.roomCode, msg.playerId, msg.sessionToken, msg.requestId);

  const ctx = socketPlayer.get(ws);
  if (!ctx) return error(ws, 'You are not currently inside a room.');
  const room = rooms.get(ctx.roomCode);
  const player = room?.players.get(ctx.playerId);
  if (!room || !player) return error(ws, 'Your room session is no longer available.');
  if (player.socket !== ws) return error(ws, 'This connection has been replaced by a newer session.');

  if (msg.type === 'request_state') return sendSnapshot(room, player);
  if (msg.type === 'attempt') return handleAttempt(room, player, msg.input, msg.questionId);
  if (msg.type === 'update_settings') {
    if (!player.isHost || room.phase !== 'lobby') return;
    room.settings = sanitiseSettings(msg.settings);
    syncTestBots(room);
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
    if (target.isBot) {
      room.settings.testBotCount = fitBotCount(room.settings.testBotCount, currentBotCount(room));
      syncTestBots(room);
    }
    return broadcastState(room);
  }
}

function hostRoom(ws: WebSocket, rawName: string, rawRequestId?: string): void {
  const requestId = sanitiseRequestId(rawRequestId);
  if (requestId && replayRoomRequest(ws, requestId)) return;

  const name = sanitiseName(rawName);
  if (!name) return error(ws, 'Please enter a valid name.', requestId);

  // An iPad tab can still have a resumable room in sessionStorage when the
  // teacher or student deliberately starts a fresh room. A WebSocket is only
  // allowed to belong to one player in one room, so leave the old room first.
  detachSocketFromCurrentRoom(ws, true);

  const code = makeRoomCode();
  const room: Room = {
    code,
    phase: 'lobby',
    roundIndex: 0,
    settings: {
      durationSeconds: 60,
      difficulty: 'standard',
      multiplicationMax: 10,
      allowNegatives: false,
      testBotCount: 0
    },
    players: new Map(),
    roundStartAt: null,
    roundEndAt: null,
    participationAwardWinnerId: null,
    participationAwardSpinStartAt: null,
    lastParticipationAwardWinnerId: null,
    emptySince: null
  };
  rooms.set(code, room);
  const player = createPlayer(name, true, 0, ws, false, false, 0);
  room.players.set(player.id, player);
  socketPlayer.set(ws, { roomCode: code, playerId: player.id });
  rememberRoomRequest(requestId, room, player);
  welcome(ws, player, room, requestId);
  broadcastState(room);
}

function joinRoom(ws: WebSocket, rawName: string, rawRoomCode: string, rawRequestId?: string): void {
  const requestId = sanitiseRequestId(rawRequestId);
  if (requestId && replayRoomRequest(ws, requestId)) return;

  const roomCode = normaliseRoomCode(rawRoomCode);
  const name = sanitiseName(rawName);
  if (!name) return error(ws, 'Please enter a valid name.', requestId);
  if (!/^\d{5}$/.test(roomCode)) return error(ws, 'Room codes must contain exactly 5 digits.', requestId);

  // Explicitly joining a code cancels any automatic resume from an older room.
  // This prevents the same socket receiving broadcasts from two rooms.
  detachSocketFromCurrentRoom(ws, true);

  const room = rooms.get(roomCode);
  if (!room) return error(ws, 'Room not found. Check the 5-digit code.', requestId);
  if (room.phase === 'finalResults') {
    return error(ws, 'This game has finished. Ask the host to return to the lobby.', requestId);
  }

  if ([...room.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return error(ws, 'That name is already being used in this room.', requestId);
  }

  makeSpaceForHuman(room);
  if (room.players.size >= 40) return error(ws, 'This room is full.', requestId);

  const waitingForNextRound = room.phase !== 'lobby';
  const player = createPlayer(name, false, room.players.size, ws, waitingForNextRound, false, 0);
  room.players.set(player.id, player);
  socketPlayer.set(ws, { roomCode, playerId: player.id });
  rememberRoomRequest(requestId, room, player);
  welcome(ws, player, room, requestId);
  broadcastState(room);
}

function resume(
  ws: WebSocket,
  rawRoomCode: string,
  playerId: string,
  sessionToken: string,
  rawRequestId?: string
): void {
  const requestId = sanitiseRequestId(rawRequestId);
  const roomCode = normaliseRoomCode(rawRoomCode);
  const room = rooms.get(roomCode);
  const player = room?.players.get(playerId);
  if (!room || !player || player.isBot || player.sessionToken !== sessionToken) {
    return error(ws, 'Resume session was not found.', requestId);
  }

  const current = socketPlayer.get(ws);
  const alreadyTarget = current?.roomCode === roomCode && current.playerId === playerId && player.socket === ws;
  if (!alreadyTarget) detachSocketFromCurrentRoom(ws, true);

  // A browser refresh can open the replacement WebSocket before the old socket
  // has emitted its close event. Retire the old mapping first so its delayed
  // close cannot mark the newly resumed player as disconnected or remove host.
  attachPlayerSocket(ws, room, player);
  welcome(ws, player, room, requestId);
  broadcastState(room);
}

function attachPlayerSocket(ws: WebSocket, room: Room, player: Player): void {
  const previousSocket = player.socket;
  if (previousSocket && previousSocket !== ws) {
    socketPlayer.delete(previousSocket);
    try { previousSocket.close(4001, 'Session resumed on a newer connection'); } catch { /* already closing */ }
  }

  player.socket = ws;
  player.connected = true;
  player.disconnectedAt = null;
  room.emptySince = null;
  socketPlayer.set(ws, { roomCode: room.code, playerId: player.id });
}

function detachSocketFromCurrentRoom(ws: WebSocket, removePlayer: boolean): void {
  const ctx = socketPlayer.get(ws);
  if (!ctx) return;
  socketPlayer.delete(ws);

  const room = rooms.get(ctx.roomCode);
  const player = room?.players.get(ctx.playerId);
  if (!room || !player || player.socket !== ws) return;

  player.socket = null;
  player.connected = false;
  player.disconnectedAt = Date.now();

  if (removePlayer) room.players.delete(player.id);

  const connectedHumans = [...room.players.values()].filter((p) => !p.isBot && p.connected);
  room.emptySince = connectedHumans.length === 0 ? Date.now() : null;
  if (removePlayer) ensureRoomHost(room, Date.now());
  broadcastState(room);
}

function rememberRoomRequest(requestId: string, room: Room, player: Player): void {
  if (!requestId) return;
  roomRequestCache.set(requestId, {
    roomCode: room.code,
    playerId: player.id,
    expiresAt: Date.now() + ROOM_REQUEST_CACHE_MS
  });
}

function replayRoomRequest(ws: WebSocket, requestId: string): boolean {
  const cached = roomRequestCache.get(requestId);
  if (!cached) return false;
  if (cached.expiresAt <= Date.now()) {
    roomRequestCache.delete(requestId);
    return false;
  }

  const room = rooms.get(cached.roomCode);
  const player = room?.players.get(cached.playerId);
  if (!room || !player || player.isBot) {
    roomRequestCache.delete(requestId);
    return false;
  }

  const current = socketPlayer.get(ws);
  const alreadyTarget = current?.roomCode === room.code && current.playerId === player.id && player.socket === ws;
  if (!alreadyTarget) {
    detachSocketFromCurrentRoom(ws, true);
    attachPlayerSocket(ws, room, player);
  }

  welcome(ws, player, room, requestId);
  broadcastState(room);
  return true;
}

function createPlayer(
  name: string,
  isHost: boolean,
  colorIndex: number,
  socket: WebSocket | null,
  waitingForNextRound: boolean,
  isBot: boolean,
  botProfileIndex: number
): Player {
  return {
    id: randomUUID(),
    sessionToken: randomBytes(18).toString('hex'),
    name,
    isHost,
    isBot,
    connected: isBot || socket !== null,
    disconnectedAt: null,
    colorIndex: colorIndex % 10,
    roundScore: 0,
    totalScore: 0,
    roundScores: [],
    roundAttemptCounts: [],
    totalAttempts: 0,
    question: null,
    lastQuestionText: '',
    socket,
    joinedAt: Date.now(),
    waitingForNextRound,
    currentStreak: 0,
    bestStreak: 0,
    roundOvertakes: 0,
    roundAttempts: 0,
    personalBestRoundScore: 0,
    beatPersonalBest: false,
    botProfileIndex,
    nextBotAnswerAt: null
  };
}

function handleAttempt(room: Room, player: Player, rawInput: string, questionId?: string): void {
  if (
    player.isBot ||
    room.phase !== 'playing' ||
    player.waitingForNextRound ||
    !player.question ||
    !room.roundEndAt ||
    Date.now() >= room.roundEndAt
  ) return;

  // Ignore a delayed keypress from an older question and immediately resend
  // the authoritative current question. This is especially important after a
  // brief reconnect where queued browser input can arrive late.
  if (questionId && questionId !== player.question.id) {
    return sendSnapshot(room, player);
  }

  const raw = String(rawInput ?? '').trim().replaceAll('−', '-');
  const answer = player.question.answer;

  if (!raw || raw.length > 7 || !/^-?\d*$/.test(raw)) {
    recordAttempt(player);
    player.currentStreak = 0;
    return sendInputResult(player, 'incorrect', raw);
  }

  if (raw === answer) {
    scoreCorrectAnswer(room, player);
    player.question = createQuestion(room, player);
    if (player.socket) send(player.socket, {
      type: 'input_result',
      status: 'correct',
      input: raw,
      roundScore: player.roundScore,
      totalScore: player.totalScore,
      currentStreak: player.currentStreak,
      bestStreak: player.bestStreak,
      roundOvertakes: player.roundOvertakes,
      roundAttempts: player.roundAttempts,
      question: questionView(player.question),
      serverNow: Date.now()
    });
    broadcastState(room);
    return;
  }

  if (raw === '-') {
    if (answer.startsWith('-')) return sendInputResult(player, 'prefix', raw);
    recordAttempt(player);
    player.currentStreak = 0;
    return sendInputResult(player, 'incorrect', raw);
  }

  if (answer.startsWith(raw)) return sendInputResult(player, 'prefix', raw);
  recordAttempt(player);
  player.currentStreak = 0;
  return sendInputResult(player, 'incorrect', raw);
}

function scoreCorrectAnswer(room: Room, player: Player): void {
  const before = calculateRank(room, player);
  recordAttempt(player);
  player.currentStreak += 1;
  player.bestStreak = Math.max(player.bestStreak, player.currentStreak);
  player.roundScore += 1;
  player.totalScore += 1;
  const after = calculateRank(room, player);
  player.roundOvertakes += Math.max(0, before - after);
}

function recordAttempt(player: Player): void {
  player.roundAttempts += 1;
  player.totalAttempts += 1;
}

function sendInputResult(player: Player, status: 'prefix' | 'incorrect', input: string): void {
  if (!player.socket) return;
  send(player.socket, {
    type: 'input_result',
    status,
    input,
    roundScore: player.roundScore,
    totalScore: player.totalScore,
    currentStreak: player.currentStreak,
    bestStreak: player.bestStreak,
    roundOvertakes: player.roundOvertakes,
    roundAttempts: player.roundAttempts,
    serverNow: Date.now()
  });
}

function calculateRank(room: Room, player: Player): number {
  const ranked = [...room.players.values()]
    .filter((p) => !p.waitingForNextRound)
    .sort(compareRoundPlayers);
  const index = ranked.findIndex((p) => p.id === player.id);
  return index < 0 ? ranked.length + 1 : index + 1;
}

function compareAccuracy(
  aCorrect: number,
  aAttempts: number,
  bCorrect: number,
  bAttempts: number
): number {
  const aDenominator = aAttempts > 0 ? aAttempts : 1;
  const bDenominator = bAttempts > 0 ? bAttempts : 1;
  return (bCorrect * aDenominator) - (aCorrect * bDenominator);
}

function compareRoundPlayers(a: Player, b: Player): number {
  return b.roundScore - a.roundScore
    || compareAccuracy(a.roundScore, a.roundAttempts, b.roundScore, b.roundAttempts)
    || b.totalScore - a.totalScore
    || compareAccuracy(a.totalScore, a.totalAttempts, b.totalScore, b.totalAttempts)
    || a.name.localeCompare(b.name);
}

function compareFinalPlayers(a: Player, b: Player): number {
  return b.totalScore - a.totalScore
    || compareAccuracy(a.totalScore, a.totalAttempts, b.totalScore, b.totalAttempts)
    || a.totalAttempts - b.totalAttempts
    || a.name.localeCompare(b.name);
}

function resetAndStart(room: Room): void {
  room.roundIndex = 0;
  room.participationAwardWinnerId = null;
  room.participationAwardSpinStartAt = null;
  for (const p of room.players.values()) {
    p.roundScore = 0;
    p.totalScore = 0;
    p.roundScores = [];
    p.roundAttemptCounts = [];
    p.totalAttempts = 0;
    p.question = null;
    p.lastQuestionText = '';
    p.waitingForNextRound = false;
    resetRoundStats(p);
  }
  startRound(room);
}

function startRound(room: Room): void {
  room.phase = 'countdown';
  room.roundStartAt = Date.now() + ROUND_COUNTDOWN_MS;
  room.roundEndAt = room.roundStartAt + room.settings.durationSeconds * 1000;
  for (const p of room.players.values()) {
    p.roundScore = 0;
    p.waitingForNextRound = false;
    resetRoundStats(p);
    p.question = createQuestion(room, p);
    p.nextBotAnswerAt = p.isBot ? room.roundStartAt + nextBotDelay(p) : null;
  }
  broadcastState(room);
}

function resetRoundStats(player: Player): void {
  player.currentStreak = 0;
  player.bestStreak = 0;
  player.roundOvertakes = 0;
  player.roundAttempts = 0;
  player.beatPersonalBest = false;
}

function finishRound(room: Room): void {
  if (room.phase !== 'playing') return;
  room.phase = 'roundResults';
  room.roundStartAt = null;
  room.roundEndAt = null;
  for (const p of room.players.values()) {
    p.roundScores[room.roundIndex] = p.waitingForNextRound ? 0 : p.roundScore;
    p.roundAttemptCounts[room.roundIndex] = p.waitingForNextRound ? 0 : p.roundAttempts;
    if (!p.waitingForNextRound) {
      p.beatPersonalBest = p.roundScore > p.personalBestRoundScore;
      p.personalBestRoundScore = Math.max(p.personalBestRoundScore, p.roundScore);
    }
    p.question = null;
    p.nextBotAnswerAt = null;
  }
  broadcastState(room);
}

function finishGame(room: Room): void {
  room.phase = 'finalResults';
  room.roundStartAt = null;
  room.roundEndAt = null;
  chooseParticipationAwardWinner(room);
  broadcastState(room);
}

function chooseParticipationAwardWinner(room: Room): void {
  const topTenHumans = [...room.players.values()]
    .filter((player) => !player.waitingForNextRound)
    .sort(compareFinalPlayers)
    .slice(0, 10)
    .filter((player) => !player.isBot && player.connected);

  if (topTenHumans.length === 0) {
    room.participationAwardWinnerId = null;
    room.participationAwardSpinStartAt = null;
    return;
  }

  const eligible = topTenHumans.length > 1
    ? topTenHumans.filter((player) => player.id !== room.lastParticipationAwardWinnerId)
    : topTenHumans;
  const pool = eligible.length > 0 ? eligible : topTenHumans;
  const winner = pool[Math.floor(Math.random() * pool.length)];

  room.participationAwardWinnerId = winner.id;
  room.lastParticipationAwardWinnerId = winner.id;
  // Allow the Final Results scene and podium to settle before the automatic spin.
  room.participationAwardSpinStartAt = Date.now() + 1_500;
}

function resetToLobby(room: Room): void {
  room.phase = 'lobby';
  room.roundIndex = 0;
  room.roundStartAt = null;
  room.roundEndAt = null;
  room.participationAwardWinnerId = null;
  room.participationAwardSpinStartAt = null;
  for (const p of room.players.values()) {
    p.roundScore = 0;
    p.totalScore = 0;
    p.roundScores = [];
    p.roundAttemptCounts = [];
    p.totalAttempts = 0;
    p.question = null;
    p.lastQuestionText = '';
    p.waitingForNextRound = false;
    p.nextBotAnswerAt = null;
    resetRoundStats(p);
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
    player.disconnectedAt = Date.now();
    player.socket = null;
  }
  rooms.delete(room.code);
}

function syncTestBots(room: Room): void {
  const humanCount = [...room.players.values()].filter((p) => !p.isBot).length;
  room.settings.testBotCount = fitBotCount(room.settings.testBotCount, 40 - humanCount);

  const bots = [...room.players.values()].filter((p) => p.isBot);
  while (bots.length > room.settings.testBotCount) {
    const bot = bots.pop();
    if (bot) room.players.delete(bot.id);
  }

  while (bots.length < room.settings.testBotCount) {
    const index = bots.length;
    const usedNames = new Set([...room.players.values()].map((p) => p.name));
    const base = BOT_NAMES[index % BOT_NAMES.length];
    let name = base;
    let suffix = 2;
    while (usedNames.has(name)) name = `${base.slice(0, 13)} ${suffix++}`;
    const bot = createPlayer(name, false, room.players.size, null, false, true, index % BOT_PROFILES.length);
    room.players.set(bot.id, bot);
    bots.push(bot);
  }
}

function makeSpaceForHuman(room: Room): void {
  const humanCountAfterJoin = [...room.players.values()].filter((p) => !p.isBot).length + 1;
  const fitted = fitBotCount(room.settings.testBotCount, 40 - humanCountAfterJoin);
  if (fitted === room.settings.testBotCount) return;
  room.settings.testBotCount = fitted;
  syncTestBots(room);
}

function fitBotCount(requested: TestBotCount, capacity: number): TestBotCount {
  const limit = Math.max(0, capacity);
  return [...BOT_COUNTS].reverse().find((value) => value <= requested && value <= limit) ?? 0;
}

function currentBotCount(room: Room): number {
  return [...room.players.values()].filter((p) => p.isBot).length;
}

function nextBotDelay(player: Player): number {
  const profile = BOT_PROFILES[player.botProfileIndex % BOT_PROFILES.length];
  return rand(profile.minDelay, profile.maxDelay);
}

function processBots(room: Room, now: number): boolean {
  if (room.phase !== 'playing' || !room.roundEndAt || now >= room.roundEndAt) return false;
  let changed = false;

  for (const bot of room.players.values()) {
    if (!bot.isBot || bot.waitingForNextRound || !bot.question) continue;
    if (!bot.nextBotAnswerAt || now < bot.nextBotAnswerAt) continue;

    const profile = BOT_PROFILES[bot.botProfileIndex % BOT_PROFILES.length];
    recordAttempt(bot);
    if (Math.random() <= profile.accuracy) {
      const before = calculateRank(room, bot);
      bot.currentStreak += 1;
      bot.bestStreak = Math.max(bot.bestStreak, bot.currentStreak);
      bot.roundScore += 1;
      bot.totalScore += 1;
      const after = calculateRank(room, bot);
      bot.roundOvertakes += Math.max(0, before - after);
      bot.question = createQuestion(room, bot);
    } else {
      bot.currentStreak = 0;
    }
    bot.nextBotAnswerAt = now + nextBotDelay(bot);
    changed = true;
  }

  return changed;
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
        a = rand(0, limit);
        b = rand(0, limit);
      } else {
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
      isBot: p.isBot,
      connected: p.connected,
      colorIndex: p.colorIndex,
      roundScore: p.roundScore,
      totalScore: p.totalScore,
      roundScores: p.roundScores,
      roundAttemptCounts: p.roundAttemptCounts,
      totalAttempts: p.totalAttempts,
      waitingForNextRound: p.waitingForNextRound,
      currentStreak: p.currentStreak,
      bestStreak: p.bestStreak,
      roundOvertakes: p.roundOvertakes,
      roundAttempts: p.roundAttempts,
      personalBestRoundScore: p.personalBestRoundScore,
      beatPersonalBest: p.beatPersonalBest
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
      participationAwardWinnerId: room.participationAwardWinnerId,
      participationAwardSpinStartAt: room.participationAwardSpinStartAt,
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

  // Ignore the close event from a stale socket that has already been replaced
  // by a resumed connection. Without this guard, a refresh could null the new
  // socket, transfer host, and stop answer responses reaching the player.
  if (player.socket !== ws) return;

  player.connected = false;
  player.disconnectedAt = Date.now();
  player.socket = null;
  const connectedHumans = [...room.players.values()].filter((p) => !p.isBot && p.connected);
  if (connectedHumans.length === 0) room.emptySince = Date.now();
  broadcastState(room);
}

function ensureRoomHost(room: Room, now: number): boolean {
  const humans = [...room.players.values()].filter((p) => !p.isBot);
  const host = humans.find((p) => p.isHost);
  if (host?.connected) return false;

  // Keep the original host during short refreshes and Wi-Fi interruptions.
  // Only transfer control after the grace window has genuinely expired.
  if (host && host.disconnectedAt && now - host.disconnectedAt < HOST_RECONNECT_GRACE_MS) return false;

  const replacement = humans
    .filter((p) => p.connected)
    .sort((a, b) => a.joinedAt - b.joinedAt)[0];
  if (!replacement) return false;

  humans.forEach((p) => { p.isHost = p.id === replacement.id; });
  return true;
}

function welcome(ws: WebSocket, player: Player, room: Room, requestId = ''): void {
  send(ws, {
    type: 'welcome',
    playerId: player.id,
    sessionToken: player.sessionToken,
    roomCode: room.code,
    isHost: player.isHost,
    ...(requestId ? { requestId } : {}),
    serverNow: Date.now()
  });
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function error(ws: WebSocket, message: string, requestId = ''): void {
  send(ws, { type: 'error', message, ...(requestId ? { requestId } : {}) });
}
function rand(min: number, max: number): number { return Math.floor(Math.random() * (max - min + 1)) + min; }
function normaliseRoomCode(value: string): string {
  return String(value ?? '').replace(/\D/g, '').slice(0, 5);
}
function sanitiseRequestId(value?: string): string {
  const id = String(value ?? '').trim();
  return /^[A-Za-z0-9-]{8,128}$/.test(id) ? id : '';
}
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
  const requestedBots = Number(value.testBotCount);
  const testBotCount = (BOT_COUNTS.includes(requestedBots as TestBotCount) ? requestedBots : 0) as TestBotCount;
  return { durationSeconds, difficulty, multiplicationMax, allowNegatives, testBotCount };
}
function makeRoomCode(): string {
  let code = '';
  do { code = String(rand(10000, 99999)); } while (rooms.has(code));
  return code;
}

setInterval(() => {
  const now = Date.now();
  for (const [requestId, cached] of roomRequestCache) {
    if (cached.expiresAt <= now) roomRequestCache.delete(requestId);
  }
  for (const room of rooms.values()) {
    if (room.phase === 'countdown' && room.roundStartAt && now >= room.roundStartAt) {
      room.phase = 'playing';
      broadcastState(room);
    }
    if (room.phase === 'playing' && room.roundEndAt && now >= room.roundEndAt) {
      finishRound(room);
      continue;
    }
    if (processBots(room, now)) broadcastState(room);
    if (ensureRoomHost(room, now)) broadcastState(room);
    if (room.emptySince && now - room.emptySince > 10 * 60 * 1000) rooms.delete(room.code);
  }
}, GAME_TICK_MS);

setInterval(() => {
  for (const ws of wss.clients) {
    if (socketAlive.get(ws) === false) {
      ws.terminate();
      continue;
    }
    socketAlive.set(ws, false);
    try { ws.ping(); } catch { ws.terminate(); }
  }
}, 20_000);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Speed Mental server listening on http://0.0.0.0:${PORT}`);
});
