import type WebSocket from 'ws';

export type Phase = 'lobby' | 'countdown' | 'playing' | 'roundResults' | 'finalResults';
export type Difficulty = 'foundation' | 'standard' | 'challenge';
export type TestBotCount = 0 | 5 | 10 | 20;

export interface GameSettings {
  durationSeconds: number;
  difficulty: Difficulty;
  multiplicationMax: 10 | 12;
  allowNegatives: boolean;
  testBotCount: TestBotCount;
}

export interface Question {
  id: string;
  text: string;
  answer: string;
}

export interface Player {
  id: string;
  sessionToken: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  colorIndex: number;
  roundScore: number;
  totalScore: number;
  roundScores: number[];
  roundAttemptCounts: number[];
  totalAttempts: number;
  question: Question | null;
  lastQuestionText: string;
  socket: WebSocket | null;
  joinedAt: number;
  waitingForNextRound: boolean;
  currentStreak: number;
  bestStreak: number;
  roundOvertakes: number;
  roundAttempts: number;
  personalBestRoundScore: number;
  beatPersonalBest: boolean;
  botProfileIndex: number;
  nextBotAnswerAt: number | null;
}

export interface Room {
  code: string;
  phase: Phase;
  roundIndex: number;
  settings: GameSettings;
  players: Map<string, Player>;
  roundStartAt: number | null;
  roundEndAt: number | null;
  participationAwardWinnerId: string | null;
  participationAwardSpinStartAt: number | null;
  lastParticipationAwardWinnerId: string | null;
  emptySince: number | null;
}

export type ClientMessage =
  | { type: 'host_room'; name: string; requestId?: string }
  | { type: 'join_room'; name: string; roomCode: string; requestId?: string }
  | { type: 'resume'; roomCode: string; playerId: string; sessionToken: string; requestId?: string }
  | { type: 'update_settings'; settings: GameSettings }
  | { type: 'start_game' }
  | { type: 'next_round' }
  | { type: 'play_again' }
  | { type: 'return_lobby' }
  | { type: 'close_room' }
  | { type: 'attempt'; input: string; questionId?: string }
  | { type: 'kick_player'; playerId: string }
  | { type: 'request_state' };
