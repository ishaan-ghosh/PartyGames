import type { Avatar, Seed } from "@party/shared";
import type { PACES, ROUND_CHOICES } from "./constants";

export type Rounds = (typeof ROUND_CHOICES)[number];
export type Pace = (typeof PACES)[number];
export interface LoftySettings { rounds: Rounds; pace: Pace }

export type LoftyAction =
  | { t: "roll" }
  /** Fly to a space: one of the roll options, or anywhere else with a free flight. */
  | { t: "move"; to: number }
  /** Place the storm; its current space leaves it where it is. */
  | { t: "storm"; space: number }
  | { t: "buy" }
  /** Send the offered island to auction. */
  | { t: "pass" }
  /** `lot` is the island being auctioned, so a late tap can't bid on the next one. 0 is "no bid". */
  | { t: "bid"; lot: number; amount: number }
  | { t: "build"; space: number }
  | { t: "done" }
  | { t: "offer"; to: string; giveSpaces: number[]; giveCoins: number; getSpaces: number[]; getCoins: number }
  | { t: "accept"; id: number }
  | { t: "decline"; id: number }
  /** Take back your open offer. */
  | { t: "cancel" };

/**
 * roll → move → (storm, on doubles) → landing → (offer → auction → bids) → build is one turn; steps
 * that don't apply are skipped. "storm" also follows a stop on the Storm Eye. "bids" shows the opened
 * bids. "paused" waits for 2 connected players before a turn. "podium" shows the standings, then "over".
 */
export type Phase = "roll" | "move" | "storm" | "offer" | "auction" | "bids" | "build" | "paused" | "podium" | "over";
/** Why the storm phase is open. After "doubles" the landing still follows. */
export type StormWhy = "doubles" | "eye" | "event";

export interface LoftyPlayer { id: string; name: string; avatar: Avatar }

export type LogKind =
  | "move" | "home" | "buy" | "auction" | "unsold" | "fee" | "nofee" | "storm" | "event" | "build" | "deal"
  | "sale" | "lifeline" | "round" | "gone" | "end";
export interface LogEntry {
  id: number;
  kind: LogKind;
  text: string;
  /** Who it is about, when it is one player. */
  who?: string;
  space?: number;
}

export interface Deal {
  id: number;
  from: string;
  to: string;
  /** What `from` hands over. */
  giveSpaces: number[];
  giveCoins: number;
  /** What `from` gets back. */
  getSpaces: number[];
  getCoins: number;
  expiresAt: number;
}

export type DealOutcome = "accepted" | "declined" | "expired" | "void" | "cancelled";
/** The last thing that happened to an offer a player made or received. Private to that player. */
export interface DealNews { id: number; outcome: DealOutcome; otherId: string; mine: boolean }

export interface Bid { playerId: string; amount: number }
export interface AuctionResult {
  space: number;
  /** Everyone still in the game, highest first; those who didn't bid are at 0. */
  bids: Bid[];
  winnerId: string | null;
  price: number;
}

export interface EventNews { id: number; playerId: string; title: string; text: string }

export interface LoftyState {
  /** Rng state: advances with every random draw. */
  seed: Seed;
  settings: LoftySettings;
  /** Seated players in join order, which is the turn order. */
  players: LoftyPlayer[];
  connected: Record<string, boolean>;
  /** When each player went offline; null while connected. */
  offlineSince: Record<string, number | null>;
  /** Kicked players: out for good. */
  kicked: string[];
  coins: Record<string, number>;
  /**
   * Total spaces flown since the start, backwards ones subtracted. The position is this modulo the
   * ring; clients animate along it, so a flight past Home Harbor goes the way it was flown.
   */
  travel: Record<string, number>;
  /** By space: the owner's id, or null (always null for specials). */
  owners: (string | null)[];
  lanterns: number[];
  storm: number;
  /** 0-based. */
  round: number;
  /** Index into `players` of the player on turn. */
  turn: number;
  phase: Phase;
  phaseStartedAt: number;
  /** When the phase times out for a connected player (turn.ts phaseDeadline applies the offline rule). Null while paused and over. */
  phaseEndsAt: number | null;
  dice: [number, number] | null;
  stormWhy: StormWhy | null;
  /** Players whose next move may go to any space. */
  freeFlight: string[];
  /** This turn's upgrade costs half (Lantern Market). */
  halfPrice: boolean;
  /** Set by an event: nobody pays fees until this player's next turn. */
  calm: string | null;
  /** The island on offer or at auction. */
  lot: number | null;
  /** Sealed bids so far, by player. Never leaves the server before the auction closes. */
  bids: Record<string, number>;
  /** The auction just closed, shown during "bids". */
  auction: AuctionResult | null;
  /** Event keys still to draw; the next one is last. */
  deck: string[];
  lastEvent: EventNews | null;
  deals: Deal[];
  dealNews: Record<string, DealNews>;
  /** Players who have used their lifeline. */
  lifelines: string[];
  /** Oldest first, at most LOG_SIZE. */
  log: LogEntry[];
  /** The next id for log entries and events. */
  nextId: number;
  /** Counted apart from the public ids, so a gap in those can't reveal that someone made an offer. */
  nextDealId: number;
}

export interface MoveOption { to: number; steps: number; by: "first" | "second" | "sum" }

export interface ViewPlayer {
  id: string;
  name: string;
  avatar: Avatar;
  connected: boolean;
  /** Removed by the host: out of the turn order and the standings. */
  kicked: boolean;
  coins: number;
  /** Coins + island prices + lantern costs. */
  worth: number;
  pos: number;
  /** See LoftyState.travel. */
  travel: number;
  freeFlight: boolean;
  /** During an auction: a bid is in. Never how much. */
  bid: boolean;
}

export interface ViewSpace {
  owner: string | null;
  lanterns: number;
  /** The fee by owner, lanterns and set. Nothing is charged under the storm or while `calm`. */
  fee: number;
}

export interface PodiumEntry { playerId: string; /** Equal scores share a place: 1, 1, 3. */ place: number; score: number }

export interface YouView {
  /** Your bid in the open auction, or null. */
  bid: number | null;
  /** Islands you can add a lantern to right now, with what it costs. Build phase, on your turn only. */
  builds: { space: number; cost: number }[];
  /** The offer you made, while it's open. */
  offer: Deal | null;
  /** Open offers made to you. */
  incoming: Deal[];
  news: DealNews | null;
}

export interface LoftyView {
  phase: Phase;
  paused: boolean;
  /** When the current phase times out, and its full length for the timer ring. Null while paused. */
  deadline: number | null;
  deadlineMs: number | null;
  /** 1-based. */
  round: number;
  rounds: number;
  /** Whose turn it is; "" on the podium. */
  turnId: string;
  dice: [number, number] | null;
  /** Move phase only: where the dice can take the player on turn. */
  options: MoveOption[];
  /** Move phase only: any other space is allowed too. */
  anywhere: boolean;
  stormWhy: StormWhy | null;
  halfPrice: boolean;
  /** Whose event stopped all fees (until their next turn), or null. */
  calm: string | null;
  players: ViewPlayer[];
  spaces: ViewSpace[];
  storm: number;
  /** The island on offer or at auction (offer, auction and bids). */
  lot: number | null;
  /** The opened bids. Bids phase only. */
  auction: AuctionResult | null;
  lastEvent: EventNews | null;
  /** Oldest first. */
  log: LogEntry[];
  /** Podium phase only. */
  podium: PodiumEntry[] | null;
  /** Seated players only; null for the TV and spectators. */
  you: YouView | null;
}
