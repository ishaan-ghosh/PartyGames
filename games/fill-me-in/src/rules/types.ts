import type { Avatar, Seed } from "@party/shared";
import type { JUDGE_TURNS, PLAY_TIMES, WRITE_INS } from "./constants";

export type JudgeTurns = (typeof JUDGE_TURNS)[number];
export type PlayTime = (typeof PLAY_TIMES)[number];
export type WriteIns = (typeof WRITE_INS)[number];

export interface FillSettings {
  /** "all" = every deck in the library at Start; otherwise deck ids (1–64 characters, at most 100). */
  decks: "all" | string[];
  judgeTurns: JudgeTurns;
  /** Seconds. */
  playTime: PlayTime;
  writeIns: WriteIns;
}

/** One entry of a play as sent: a hand card id (from YouView.hand) or a write-in's raw text. */
export type PlayEntry = { card: string } | { writeIn: string };

export type FillAction =
  | { t: "play"; answers: PlayEntry[] }
  | { t: "reveal" }
  | { t: "bet"; answerId: string }
  | { t: "pick"; answerId: string };

/**
 * play → reveal → pick → score is one round (one answer skips straight to score). "notice" shows
 * "Round skipped" or "No answers" for 3 s. "paused" waits between rounds for 3 connected players.
 * "podium" shows the final standings for 10 s. "over" ends the game; the room then returns to the lobby.
 */
export type Phase = "play" | "reveal" | "pick" | "score" | "notice" | "paused" | "podium" | "over";
export type NoticeKind = "skipped" | "noAnswers";

export interface FillPlayer {
  id: string;
  name: string;
  avatar: Avatar;
}

/** A play entry as stored: an index into `cards.answers`, or a cleaned write-in. */
export type StoredEntry = { card: number } | { writeIn: string };

export interface Play {
  playerId: string;
  entries: StoredEntry[];
}

export interface FillState {
  /** Rng state: advances with every random draw. */
  seed: Seed;
  /** Fixed at setup: the rev of every card save part (the kept cards never change during a game). */
  cardRev: string;
  settings: FillSettings;
  /** Seated players in join order. Judge order is this order. */
  players: FillPlayer[];
  scores: Record<string, number>;
  connected: Record<string, boolean>;
  /** When each player went offline; null while connected. A kick keeps an earlier drop time. */
  offlineSince: Record<string, number | null>;
  /** Players a restart dropped during this Play who aren't back yet. Play waits for them. Missing in older saves. */
  returning?: string[];
  /** Kicked players: offline for good, still on the scoreboard. */
  kicked: string[];
  /** The kept cards (spec §2 Cards). splitSave moves them into parts; empty in the room record. */
  cards: { prompts: string[]; answers: string[] };
  /** Lengths of cards.prompts and cards.answers, kept in the room record to check restored parts. */
  promptCount: number;
  answerCount: number;
  /** Answer card indices. The top of the pile is the end of the array. */
  draw: number[];
  discard: number[];
  /** Player id → answer card indices in hand. */
  hands: Record<string, number[]>;
  writeInsLeft: Record<string, number>;
  /** 0-based. Round r's judge is players[r % players.length]; its prompt is cards.prompts[r]. */
  round: number;
  /** Rounds in this game: players × judgeTurns (fewer only if setup got fewer prompts). */
  rounds: number;
  phase: Phase;
  /**
   * When the current phase moves on. play, score, notice, podium: its deadline. reveal: when the next
   * answer reveals itself. pick: the normal pick deadline (round.ts pickDeadline applies the
   * judge-offline rule). paused: the next end check, i.e. the next time an offline judge of a remaining
   * round reaches JUDGE_GONE_MS offline, or null. over: null.
   */
  phaseEndsAt: number | null;
  notice: NoticeKind | null;
  /** This round's plays, in submission order. */
  plays: Play[];
  /** Reveal order: indices into `plays`. An answer's id is its position here, as a string. */
  order: number[];
  /** How many of `order` are revealed. */
  revealed: number;
  lastRevealAt: number | null;
  /** Bettor id → answer position (index into `order`). */
  bets: Record<string, number>;
  /** The winning answer position once picked; null before, or when nobody won. */
  winner: number | null;
  /** The pick timed out into a crowd pick (winner may then be null: nobody bet). */
  crowd: boolean;
  /** Points gained this round, filled at Score. */
  gained: Record<string, number>;
}

export interface ViewPlayer {
  id: string;
  name: string;
  avatar: Avatar;
  score: number;
  connected: boolean;
  /** Played an answer this round (play through score). */
  played: boolean;
  judge: boolean;
}

/** A revealed answer. `parts` has one text per blank (one for a prompt with no blank). */
export interface ViewAnswer {
  id: string;
  parts: string[];
  /** Only on the viewer's own answer. */
  mine?: true;
}

export interface RoundResult {
  /** The winning answer's id, or null when nobody won (a crowd pick with no bets). */
  winnerId: string | null;
  crowd: boolean;
  /** Answer id → author id, for every answer this round. */
  authors: Record<string, string>;
  /** Bettor id → answer id, for every bet. */
  bets: Record<string, string>;
  /** Player id → points gained this round (only players who gained). */
  gained: Record<string, number>;
}

export interface PodiumEntry {
  playerId: string;
  /** Equal scores share a place: 1, 1, 3. */
  place: number;
  score: number;
}

export interface YouView {
  /** Your hand: card ids to send in `play`, with their text. */
  hand: { id: string; text: string }[];
  writeInsLeft: number;
  /** You are this round's judge (play through score). */
  judging: boolean;
  /** Your answer's entry texts once you've played this round, else null. */
  played: string[] | null;
  /** The answer id you bet on this round, or null. */
  bet: string | null;
}

export interface FillView {
  phase: Phase;
  paused: boolean;
  /** What phones count down to, in play and pick only (pick: the crowd-pick time while the judge is offline). Else null. */
  deadline: number | null;
  /** That countdown's full length, for the timer ring. Null when deadline is. */
  deadlineMs: number | null;
  /** Reveal only: when the next answer appears by itself. Else null. */
  nextRevealAt: number | null;
  /** 1-based, capped at `rounds`. */
  round: number;
  rounds: number;
  /** This round's judge; "" on the podium. */
  judgeId: string;
  /** The round's prompt (play through score); null while paused, on a notice and on the podium. */
  prompt: { text: string; blanks: number } | null;
  /** Seated players in seat order, kicked ones included (connected: false). */
  players: ViewPlayer[];
  /** Answers played this round, revealed or not. */
  answerCount: number;
  /** Revealed answers, in reveal order. */
  revealed: ViewAnswer[];
  /** Betting is on this round (3+ answers). */
  betting: boolean;
  betCount: number;
  notice: NoticeKind | null;
  /** Score phase only. */
  result: RoundResult | null;
  /** Podium phase only. */
  podium: PodiumEntry[] | null;
  /** Seated players only; null for the TV and spectators. */
  you: YouView | null;
}
