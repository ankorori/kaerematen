export type Phase = "lobby" | "answering" | "reveal" | "voting" | "cleared";

export type GameMode = "streak" | "quiz" | "night" | "werewolf";

export type WerewolfRole = "villager" | "werewolf";

export interface PrivateRoleInfo {
  role: WerewolfRole;
  allyNames: string[];
}

export type WerewolfWinReason =
  | "matched"
  | "wolf_caught"
  | "wolf_escaped"
  | "wolf_left";

export interface WerewolfVoteTally {
  playerId: string;
  nickname: string;
  votes: number;
  voters: string[];
}

export interface WerewolfState {
  round: number;
  maxRounds: number;
  matchCount: number;
  matchGoal: number;
  wolfCount: number;
  votedPlayerIds: string[];
  winner: WerewolfRole | null;
  winReason: WerewolfWinReason | null;
  wolfPlayerIds: string[];
  wolfNames: string[];
  executedPlayerId: string | null;
  voteTallies: WerewolfVoteTally[];
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  hasAnswered: boolean;
  answer: string | null;
  score: number;
  isCorrect: boolean | null;
}

export interface QuestionCategoryInfo {
  id: string;
  label: string;
}

export interface RoomSettings {
  answerDurationMs: number;
  categoryIds: string[];
  mode: GameMode;
  quizChapterIds: string[];
  nightCategoryIds: string[];
  werewolfCategoryIds: string[];
  werewolfMaxRounds: number;
  werewolfMatchGoal: number;
  werewolfWolfCount: number;
}

export interface RoomState {
  roomId: string;
  phase: Phase;
  players: PublicPlayer[];
  hostPlayerId: string | null;
  streak: number;
  goal: number;
  questionNumber: number;
  totalQuestions: number;
  currentQuestion: string | null;
  correctAnswerText: string | null;
  answerDeadline: number | null;
  lastResult: { matched: boolean; forced: boolean; milestone: boolean } | null;
  settings: RoomSettings;
  availableCategories: QuestionCategoryInfo[];
  availableQuizChapters: QuestionCategoryInfo[];
  availableNightCategories: QuestionCategoryInfo[];
  availableWerewolfCategories: QuestionCategoryInfo[];
  werewolf: WerewolfState | null;
}

export type JoinResult =
  | { ok: true; playerId: string; isHost: boolean }
  | { ok: false; message: string };

export type WatchResult = { ok: true } | { ok: false; message: string };

export interface ClientToServerEvents {
  create_room: (ack: (res: { roomId: string; hostToken: string }) => void) => void;
  join: (
    payload: { roomId: string; nickname: string; hostToken?: string },
    ack: (res: JoinResult) => void,
  ) => void;
  watch: (payload: { roomId: string }, ack: (res: WatchResult) => void) => void;
  update_settings: (payload: {
    answerDurationSec?: number;
    categoryIds?: string[];
    mode?: GameMode;
    quizChapterIds?: string[];
    nightCategoryIds?: string[];
    werewolfCategoryIds?: string[];
    werewolfMaxRounds?: number;
    werewolfMatchGoal?: number;
    werewolfWolfCount?: number;
  }) => void;
  start_game: () => void;
  submit_answer: (payload: { text: string }) => void;
  force_match: () => void;
  toggle_correct: (payload: { playerId: string }) => void;
  advance: () => void;
  start_vote: () => void;
  submit_vote: (payload: { targetPlayerId: string }) => void;
  close_vote: () => void;
  restart_game: () => void;
}

export interface ServerToClientEvents {
  state: (state: RoomState) => void;
  role: (roleInfo: PrivateRoleInfo | null) => void;
}
