import type { Avatar, Seed } from "@party/shared";
import type { PACKS, POPS, SPEEDS } from "./constants";

export type Pops = (typeof POPS)[number];
export type Speed = (typeof SPEEDS)[number];
export type Pack = (typeof PACKS)[number];

export interface PuffSettings {
  pops: Pops;
  speed: Speed;
  /** Empty only when there are custom categories to play instead. */
  packs: Pack[];
  customCategories: string[];
}

export type Vote = "nope" | "nice";

export type PuffAction = { t: "answer"; text: string } | { t: "vote"; answerId: string; vote: Vote };

/**
 * ready → puffing → pop is one round. "paused" waits between rounds for 2 connected players. "podium"
 * shows the final standings. "over" ends the game; the room then returns to the lobby.
 */
export type Phase = "ready" | "puffing" | "pop" | "paused" | "podium" | "over";

/** How swollen the puffer looks. The only hint of the fuse that anyone gets. */
export type Stage = 0 | 1 | 2 | 3 | 4;

export interface PuffPlayer {
  id: string;
  name: string;
  avatar: Avatar;
}

export interface Answer {
  /** Unique in the whole game, so a late vote can't land on another round's answer. */
  id: string;
  playerId: string;
  text: string;
  /** Voter id → vote. */
  votes: Record<string, Vote>;
  /** Voting is on. Turned off by the timer at `openUntil`, or by the pop. */
  open: boolean;
  openUntil: number;
  struck: boolean;
  deep: boolean;
}

export interface Refusal {
  text: string;
  /** The answer it matched. */
  match: string;
  /** That answer had been voted out, rather than still standing. */
  struck: boolean;
  /** Counts a player's refusals this round, so the phone can tell a repeat from the same one. */
  n: number;
}

/** The hidden clock of the round being puffed: when it pops, and when each stage begins. */
export interface Fuse {
  popAt: number;
  /** Start times of stages 1–4, ascending. */
  marks: number[];
}

export interface PuffState {
  /**
   * Rng state for every draw: categories, orders and fuses. Never sent. Trying every 128-bit seed is out of
   * reach. The generator isn't a cryptographic one, but the little that players see of its draws gives no
   * known way back to its state.
   */
  seed: Seed;
  settings: PuffSettings;
  /** Seated players in join order, kicked ones included. */
  players: PuffPlayer[];
  scores: Record<string, number>;
  connected: Record<string, boolean>;
  /** When each player went offline; null while connected. */
  offlineSince: Record<string, number | null>;
  kicked: string[];
  /** Indices into categoryPool(settings) not played yet. The next one is at the end. */
  deck: number[];
  category: string;
  /** Rounds begun, skipped ones included, so a skipped round's fuse is never lit again. */
  round: number;
  /** Pops so far. The game ends at settings.pops. */
  popped: number;
  phase: Phase;
  /** When ready, pop or podium moves on. Null in other phases. */
  phaseEndsAt: number | null;
  /** Null outside puffing. */
  fuse: Fuse | null;
  stage: Stage;
  /** This round's order, kicked players left out. */
  order: string[];
  /** Who the puffer faces. Null only when everyone in the order was kicked. */
  holderId: string | null;
  /** Goes up every time the puffer turns, so a phone can tell whether a turn is still the same one. */
  turn: number;
  answers: Answer[];
  nextAnswerId: number;
  /** Times each player was sent back this round. */
  sentBack: Record<string, number>;
  /** Each player's last answer this turn, if it was refused. */
  refused: Record<string, Refusal>;
  /** Who the last pop hit, or null. They start the next round. */
  spikedId: string | null;
  /** Points the last pop took from them. */
  lost: number;
  /** Players the last pop gave the bonus. */
  bonusIds: string[];
}

export interface ViewPlayer extends PuffPlayer {
  score: number;
  connected: boolean;
}

export interface ViewAnswer {
  id: string;
  playerId: string;
  text: string;
  nope: number;
  nice: number;
  /** Votes that settle it, as things stand. */
  needNope: number;
  needNice: number;
  open: boolean;
  struck: boolean;
  deep: boolean;
}

export interface PopResult {
  /** Null when the pop hit nobody (the player it faced was offline). */
  spikedId: string | null;
  lost: number;
  bonusIds: string[];
}

export interface PodiumEntry {
  playerId: string;
  /** Equal scores share a place: 1, 1, 3. */
  place: number;
  score: number;
}

export interface YouView {
  /** Answer id → your vote, for this round's answers. */
  votes: Record<string, Vote>;
  refused: Refusal | null;
}

/** Nothing in here may say when the puffer pops, or when anything else is due: see view.ts. */
export interface PuffView {
  phase: Phase;
  /** Changes with every round begun, skipped ones included. */
  round: number;
  /** The pop this round is heading for (or has just had), 1-based. */
  pop: number;
  pops: number;
  /** Null while paused and on the podium. */
  category: string | null;
  /** Player ids in the order the puffer goes round. */
  order: string[];
  holderId: string | null;
  turn: number;
  stage: Stage;
  /** This round's answers, oldest first. */
  answers: ViewAnswer[];
  /** Seated players in join order, kicked ones included (connected: false). */
  players: ViewPlayer[];
  /** Pop phase only. */
  result: PopResult | null;
  /** Podium phase only. */
  podium: PodiumEntry[] | null;
  /** Seated players only; null for the TV and late joiners. */
  you: YouView | null;
}
