/** Lofty's numbers (spec §2 and §3). Times are in ms, money in coins. */
export const GAME_ID = "lofty";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const ROUND_CHOICES = [6, 10, 14] as const;
export const PACES = ["relaxed", "quick"] as const;

export const START_COINS = 500;
/** For passing or reaching Home Harbor. */
export const HOME_PASS = 100;
/** On top of HOME_PASS, for stopping there. */
export const HOME_STOP = 50;
export const MIN_BID = 10;
export const MAX_LANTERNS = 3;
/** Ending a payment you couldn't cover with less than this earns the one-time lifeline. */
export const LIFELINE_BELOW = 50;
export const LIFELINE = 150;

/** Decision timers at the relaxed pace. Quick halves them. */
export const ROLL_MS = 15_000;
export const MOVE_MS = 20_000;
export const STORM_MS = 15_000;
export const OFFER_MS = 15_000;
export const AUCTION_MS = 15_000;
export const BUILD_MS = 15_000;
/** How long everyone sees the opened bids. Not a decision, so the pace doesn't change it. */
export const BIDS_MS = 5_000;
export const DEAL_MS = 45_000;
export const PODIUM_MS = 12_000;
/** A player who has been offline a while: their decisions time out this soon after they start. */
export const OFFLINE_MS = 4_000;
/** Nobody is given up on before this long after they drop. A phone's first try to reconnect alone takes 3 to 4 s. */
export const DROP_GRACE_MS = 10_000;

/** Seated players that must be connected for a turn to start. */
export const MIN_CONNECTED = 2;
export const LOG_SIZE = 12;
/** The storm drifts 1 to this many spaces after each round. */
export const MAX_DRIFT = 3;
/** Coins in one direction of a deal, as an upper bound for parsing. */
export const MAX_COINS = 1_000_000;
