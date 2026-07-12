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

export interface PlayerSummary {
  id: string;
  name: string;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  colorIndex: number;
  roundScore: number;
  totalScore: number;
  roundScores: number[];
  roundAttemptCounts: number[];
  totalAttempts: number;
  waitingForNextRound: boolean;
  currentStreak: number;
  bestStreak: number;
  roundOvertakes: number;
  roundAttempts: number;
  personalBestRoundScore: number;
  beatPersonalBest: boolean;
}

export interface QuestionView {
  id: string;
  text: string;
  answerLength: number;
}

export interface RoomSnapshot {
  roomCode: string;
  phase: Phase;
  roundIndex: number;
  operationName: string;
  settings: GameSettings;
  players: PlayerSummary[];
  roundStartAt: number | null;
  roundEndAt: number | null;
  participationAwardWinnerId: string | null;
  participationAwardSpinStartAt: number | null;
  serverNow: number;
  question: QuestionView | null;
}

export type ServerMessage =
  | { type: 'welcome'; playerId: string; sessionToken: string; roomCode: string; isHost: boolean; requestId?: string; serverNow: number }
  | { type: 'state'; state: RoomSnapshot }
  | {
      type: 'input_result';
      status: 'prefix' | 'correct' | 'incorrect';
      input: string;
      roundScore: number;
      totalScore: number;
      currentStreak: number;
      bestStreak: number;
      roundOvertakes: number;
      roundAttempts: number;
      question?: QuestionView;
      serverNow: number;
    }
  | { type: 'error'; message: string; requestId?: string }
  | { type: 'kicked'; message: string };

export type ClientMessage =
  | { type: 'host_room'; name: string; requestId: string }
  | { type: 'join_room'; name: string; roomCode: string; requestId: string }
  | { type: 'resume'; roomCode: string; playerId: string; sessionToken: string; requestId: string }
  | { type: 'update_settings'; settings: GameSettings }
  | { type: 'start_game' }
  | { type: 'next_round' }
  | { type: 'play_again' }
  | { type: 'return_lobby' }
  | { type: 'close_room' }
  | { type: 'attempt'; input: string; questionId?: string }
  | { type: 'kick_player'; playerId: string }
  | { type: 'request_state' };
