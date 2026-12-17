// ゲーム全体で共有する設定値・デフォルト値。
export const GOAL = 10;

// 連続一致がこの倍数に達するたびに特別演出を出す。
export const MILESTONE_INTERVAL = 3;

export const DEFAULT_ANSWER_DURATION_SEC = 90;
export const MIN_ANSWER_DURATION_SEC = 15;
export const MAX_ANSWER_DURATION_SEC = 180;

// ホストが選べる回答時間(秒)の候補。
export const ANSWER_DURATION_CHOICES_SEC = [30, 45, 60, 90, 120, 150] as const;

// デフォルトのゲームモード("streak" = 一致するまで終われまテン, "quiz" = クイズモード, "night" = 深夜モード, "werewolf" = 一致人狼モード)。
export const DEFAULT_MODE = "streak" as const;

// 一致人狼モードの設定値。
export const WEREWOLF_MIN_PLAYERS = 3;
export const WEREWOLF_ROUND_CHOICES = [3, 5, 7] as const;
export const DEFAULT_WEREWOLF_MAX_ROUNDS = 5;
export const DEFAULT_WEREWOLF_MATCH_GOAL = 3;
export const DEFAULT_WEREWOLF_WOLF_COUNT = 1;
export const WEREWOLF_WOLF_COUNT_CHOICES = [1, 2] as const;
