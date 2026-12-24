/** Fill Me In's numbers (spec §2). Times are in ms unless the name says otherwise. */
export const GAME_ID = "fill-me-in";
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const HAND_SIZE = 7;
/** Start is refused below this many answers per player (spec §2 Cards). */
export const MIN_ANSWERS_PER_PLAYER = 8;
export const JUDGE_TURNS = [1, 2, 3] as const;
/** Seconds. */
export const PLAY_TIMES = [45, 60, 90] as const;
export const WRITE_INS = [0, 1, 2, 3] as const;
export const MAX_DECK_IDS = 100;
export const MAX_DECK_ID_LENGTH = 64;
/** Write-in length after cleaning, in code points. */
export const WRITE_IN_MAX = 80;
/** An unrevealed answer reveals itself this long after the previous one; also the last answer's minimum betting time. */
export const REVEAL_STEP_MS = 8_000;
export const PICK_MS = 45_000;
/** The judge's Next is refused this soon after the last reveal, so a tap racing the auto-reveal can't show two answers. */
export const NEXT_GUARD_MS = 1_000;
export const SCORE_MS = 6_000;
export const NOTICE_MS = 3_000;
export const PODIUM_MS = 10_000;
/** A judge offline this long (or kicked) is gone: their round is skipped, or crowd-picked mid-round. */
export const JUDGE_GONE_MS = 10_000;
/** Seated players that must be connected for a round to start. */
export const MIN_CONNECTED = 3;
export const MIN_ANSWERS_FOR_BETS = 3;
export const WIN_POINTS = 3;
export const BET_POINTS = 1;
/** Cards per save part (spec §4 Saving the game's cards). */
export const SAVE_PART_CARDS = 500;
