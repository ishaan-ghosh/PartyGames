/** Puff Up's numbers (spec §2). Times are in ms. */
export const GAME_ID = "puff-up";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;

export const POPS = [5, 8, 12] as const;
export const SPEEDS = ["chill", "normal", "frantic"] as const;
export const PACKS = ["everyday", "silly", "brainy"] as const;
export const MAX_CUSTOM = 40;
/** Code points, like ANSWER_MAX. */
export const CUSTOM_MAX = 60;
export const ANSWER_MAX = 40;
/** Answers in a round. No real round gets near it; it stops two scripts from passing the puffer for ever. */
export const MAX_ANSWERS = 200;

export const READY_MS = 4_000;
export const POP_MS = 5_000;
export const PODIUM_MS = 10_000;
/** How long an answer can be voted on. */
export const VOTE_MS = 5_000;
/** The puffer moves on from a player who has been offline this long. */
export const AWAY_MS = 3_000;
/** The same after the room itself restarted: every phone is away then, and they come back a few seconds apart. */
export const RESTART_AWAY_MS = 10_000;
/** Seated players that must be connected for a round to start. */
export const MIN_CONNECTED = 2;

/** Shortest and longest fuse per speed. */
export const FUSE_MS: Record<(typeof SPEEDS)[number], readonly [min: number, max: number]> = {
  chill: [45_000, 80_000],
  normal: [30_000, 60_000],
  frantic: [18_000, 38_000],
};
/** What an answer leaves of the remaining fuse. */
export const ANSWER_BURN = 0.97;
/** Whoever the puffer turns to always has at least this long. */
export const MIN_LEFT_MS = 1_500;
export const DEEP_CUT_MS = 4_000;
/** Deep cuts that add time in a round. More still score, or a table that likes everything would never see a pop. */
export const MAX_BREATHS = 3;
/** Where stages 1–3 begin, as shares of the fuse. Each moves by up to STAGE_JITTER either way. */
export const STAGE_SHARES = [0.2, 0.4, 0.6] as const;
export const STAGE_JITTER = 0.08;
/** Stage 4 begins anywhere in here. */
export const LAST_STAGE_SHARE = [0.7, 0.9] as const;

export const MAX_SEND_BACKS = 2;
export const SPIKE_POINTS = 2;
/** Standing answers in a round that earn the +1 bonus at the pop. */
export const BONUS_ANSWERS = 2;
/** A deep cut needs at least this many Nice! votes, however few players there are. */
export const MIN_NICE = 2;
