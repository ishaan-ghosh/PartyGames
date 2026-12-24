import { ARCHIPELAGOS, BOARD, feeFor, islandAt, ownedInSet, spacesOf, type SpecialKind } from "../rules/board";
import { MIN_BID } from "../rules/constants";
import type { DealNews, LoftyAction, LoftyView, Phase, ViewPlayer } from "../rules/types";

/** Pure helpers for what the phone, the TV and the boards say. */

export function playerOf(v: LoftyView, id: string): ViewPlayer | undefined {
  return v.players.find((p) => p.id === id);
}

export function nameOf(v: LoftyView, id: string): string {
  return playerOf(v, id)?.name ?? "Someone";
}

export const spaceName = (space: number): string => BOARD[space]?.name ?? "";

/** What a visitor pays there right now. */
export function feeCharged(v: LoftyView, space: number): number {
  return v.storm === space || v.calm !== null ? 0 : (v.spaces[space]?.fee ?? 0);
}

export const SPECIAL_ICON: Record<SpecialKind, string> = { home: "🏠", gust: "💨", skyport: "🛫", market: "🏮", eye: "🌀" };
export const SPECIAL_TEXT: Record<SpecialKind, string> = {
  home: "Collect 50 more",
  gust: "Draw an event",
  skyport: "Next move goes anywhere",
  market: "Half-price lantern",
  eye: "Move the storm",
};

export interface StopInfo { kind: "free" | "mine" | "theirs" | "special"; name: string; detail: string }

/** What stopping on a space would mean for a player. */
export function stopInfo(v: LoftyView, space: number, meId: string): StopInfo {
  const here = BOARD[space]!;
  if (here.kind !== "island") return { kind: "special", name: here.name, detail: SPECIAL_TEXT[here.kind] };
  const owner = v.spaces[space]?.owner ?? null;
  if (owner === null) {
    const coins = playerOf(v, meId)?.coins ?? 0;
    return { kind: "free", name: here.name, detail: coins < here.price ? `${here.price}: goes to auction` : `For sale: ${here.price}` };
  }
  if (owner === meId) return { kind: "mine", name: here.name, detail: "Yours" };
  const fee = feeCharged(v, space);
  const due = fee > 0 ? `pay ${fee}` : v.storm === space ? "free, under the storm" : "free for now";
  return { kind: "theirs", name: here.name, detail: `${nameOf(v, owner)}'s: ${due}` };
}

// ── turns ────────────────────────────────────────────────────────────────

const TURN_PHASES = new Set<Phase>(["roll", "move", "storm", "offer", "build"]);

/** This player has something to decide right now. */
export function myDecision(v: LoftyView, meId: string): boolean {
  if (v.you === null) return false;
  if (v.phase === "auction") return v.you.bid === null;
  return TURN_PHASES.has(v.phase) && v.turnId === meId;
}

/** One line on what the player on turn is doing, for everyone else. */
export function turnLine(v: LoftyView): string {
  const who = nameOf(v, v.turnId);
  switch (v.phase) {
    case "roll":
      return `${who} is up next`;
    case "move":
      return v.dice ? `${who} rolled ${v.dice[0]} and ${v.dice[1]}` : `${who} is choosing a move`;
    case "storm":
      return `${who} is moving the storm`;
    case "offer":
      return `${who} can buy ${v.lot === null ? "an island" : spaceName(v.lot)}`;
    case "auction":
      return "Sealed bids, please!";
    case "bids":
      return "The bids are open";
    case "build":
      return `${who} can light a lantern`;
    case "paused":
      return "Waiting for players…";
    case "podium":
    case "over":
      return "Final standings";
  }
}

/** The countdown to show: decisions only. */
export function timerFor(v: LoftyView): { endsAt: number; totalMs: number } | null {
  if (!TURN_PHASES.has(v.phase) && v.phase !== "auction") return null;
  return v.deadline === null || v.deadlineMs === null ? null : { endsAt: v.deadline, totalMs: v.deadlineMs };
}

// ── standings ────────────────────────────────────────────────────────────

export interface Standing { player: ViewPlayer; islands: number }

/** Everyone still in the game, richest first. */
export function standings(v: LoftyView): Standing[] {
  const rows = v.players.filter((p) => !p.kicked).sort((a, b) => b.worth - a.worth);
  return rows.map((player) => ({ player, islands: v.spaces.filter((s) => s.owner === player.id).length }));
}

export interface OwnedSet { name: string; color: string; spaces: number[]; fee: number[] }

/** A player's islands, by archipelago in board order. */
export function mySets(v: LoftyView, meId: string): OwnedSet[] {
  return ARCHIPELAGOS.map((a, k) => {
    const spaces = spacesOf(k).filter((i) => v.spaces[i]?.owner === meId);
    return { name: a.name, color: a.color, spaces, fee: spaces.map((i) => v.spaces[i]!.fee) };
  }).filter((g) => g.spaces.length > 0);
}

/** What one more lantern does to an island's fee. */
export function upgradeLine(v: LoftyView, space: number): string {
  const { owner, lanterns, fee } = v.spaces[space]!;
  if (owner === null) return "";
  const next = feeFor(islandAt(space)!.price, lanterns + 1, ownedInSet(v.spaces.map((s) => s.owner), space, owner));
  return `Fee goes from ${fee} to ${next}`;
}

// ── bids ─────────────────────────────────────────────────────────────────

/** The nearest allowed bid: 0, or MIN_BID to everything you have. */
export function clampBid(amount: number, coins: number): number {
  if (amount <= 0 || coins < MIN_BID) return 0;
  return Math.min(Math.max(amount, MIN_BID), coins);
}

export function bidSteps(bid: number, coins: number): { down: number; up: number; more: number; all: number } {
  return { down: clampBid(bid - 10 < MIN_BID ? 0 : bid - 10, coins), up: clampBid(bid + 10, coins), more: clampBid(bid + 50, coins), all: clampBid(coins, coins) };
}

// ── deals ────────────────────────────────────────────────────────────────

export interface Draft { to: string | null; give: number[]; get: number[]; giveCoins: number; getCoins: number }
export const EMPTY_DRAFT: Draft = { to: null, give: [], get: [], giveCoins: 0, getCoins: 0 };

export function toggleSpace(spaces: readonly number[], space: number): number[] {
  return spaces.includes(space) ? spaces.filter((i) => i !== space) : [...spaces, space];
}

export function stepCoins(coins: number, by: number, max: number): number {
  return Math.min(Math.max(coins + by, 0), max);
}

/** The draft without anything the players no longer have (the game goes on while someone writes an offer). */
export function pruneDraft(d: Draft, v: LoftyView, meId: string): Draft {
  const has = (id: string | null, spaces: number[]) => spaces.filter((i) => id !== null && v.spaces[i]?.owner === id);
  const other = d.to === null ? undefined : playerOf(v, d.to);
  const to = other && !other.kicked ? other.id : null;
  return {
    to,
    give: has(meId, d.give),
    get: has(to, d.get),
    giveCoins: Math.min(d.giveCoins, playerOf(v, meId)?.coins ?? 0),
    getCoins: to === null ? 0 : Math.min(d.getCoins, other!.coins),
  };
}

/** What still keeps the draft from being sent, or null. */
export function draftProblem(d: Draft): string | null {
  if (d.to === null) return "Pick a partner";
  return d.give.length + d.get.length + d.giveCoins + d.getCoins === 0 ? "Add something first" : null;
}

export function draftAction(d: Draft): LoftyAction | null {
  if (d.to === null || draftProblem(d) !== null) return null;
  return { t: "offer", to: d.to, giveSpaces: d.give, giveCoins: d.giveCoins, getSpaces: d.get, getCoins: d.getCoins };
}

export function dealLine(spaces: readonly number[], coins: number): string {
  const parts = spaces.map(spaceName);
  if (coins > 0) parts.push(`${coins} coins`);
  if (parts.length === 0) return "nothing";
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export function newsLine(news: DealNews, other: string): string {
  switch (news.outcome) {
    case "accepted":
      return `You made a deal with ${other}.`;
    case "declined":
      return news.mine ? `${other} said no to your offer.` : `You turned ${other} down.`;
    case "expired":
      return news.mine ? `${other} didn't answer your offer in time.` : `${other}'s offer ran out.`;
    case "void":
      return news.mine ? `Your offer to ${other} fell through.` : `${other}'s offer fell through.`;
    case "cancelled":
      return news.mine ? "You took your offer back." : `${other} took their offer back.`;
  }
}

// ── the board ────────────────────────────────────────────────────────────

/** The number on an island: its price while unowned, else what a visitor pays now. */
export function plaqueNumber(v: LoftyView, space: number): string {
  const island = islandAt(space);
  if (!island) return "";
  return v.spaces[space]?.owner === null ? String(island.price) : String(feeCharged(v, space));
}

/** Each player's place in the queue of ships on their space, and how many share it. Kicked players have no ship. */
export function berths(v: LoftyView): Map<string, { slot: number; of: number }> {
  const flying = v.players.filter((p) => !p.kicked);
  const out = new Map<string, { slot: number; of: number }>();
  for (const p of flying) {
    const here = flying.filter((x) => x.pos === p.pos);
    out.set(p.id, { slot: here.indexOf(p), of: here.length });
  }
  return out;
}

// ── sounds ───────────────────────────────────────────────────────────────

export type LoftyCue = "card" | "pop" | "turnEnd" | "fanfare";

/** What useLoftySounds compares between two views. */
export interface SoundSnap { phase: Phase; storm: number; log: { id: number; kind: string }[] }

export function soundSnap(v: LoftyView): SoundSnap {
  return { phase: v.phase, storm: v.storm, log: v.log.map(({ id, kind }) => ({ id, kind })) };
}

export function soundCues(prev: SoundSnap, next: SoundSnap): LoftyCue[] {
  const seen = prev.log.at(-1)?.id ?? 0;
  const fresh = new Set(next.log.filter((e) => e.id > seen).map((e) => e.kind));
  const cues: LoftyCue[] = [];
  if (fresh.has("buy") || fresh.has("auction")) cues.push("card");
  if (fresh.has("fee")) cues.push("pop");
  if (next.storm !== prev.storm) cues.push("turnEnd");
  if (next.phase === "podium" && prev.phase !== "podium") cues.push("fanfare");
  return cues;
}
