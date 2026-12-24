import { islandAt } from "./board";
import { DEAL_MS } from "./constants";
import { gain } from "./money";
import { isSeated, nameOf, note, refuse, type Result } from "./state";
import type { Deal, DealOutcome, LoftyAction, LoftyState, Phase } from "./types";

/** Coins are committed to bids during an auction, and nothing trades while paused or once it's over. */
const NO_DEALS = new Set<Phase>(["auction", "paused", "podium", "over"]);
export const dealsOpen = (phase: Phase): boolean => !NO_DEALS.has(phase);

/** Both sides still have what the deal hands over. */
export function canHonour(s: LoftyState, d: Omit<Deal, "id" | "expiresAt">): boolean {
  return (
    isSeated(s, d.from) && isSeated(s, d.to) &&
    d.giveSpaces.every((i) => s.owners[i] === d.from) && d.getSpaces.every((i) => s.owners[i] === d.to) &&
    s.coins[d.from]! >= d.giveCoins && s.coins[d.to]! >= d.getCoins
  );
}

/** Removes an offer and tells both sides, privately, how it ended. */
function settle(s: LoftyState, d: Deal, outcome: DealOutcome): void {
  s.deals = s.deals.filter((x) => x !== d);
  s.dealNews[d.from] = { id: d.id, outcome, otherId: d.to, mine: true };
  s.dealNews[d.to] = { id: d.id, outcome, otherId: d.from, mine: false };
}

export function onOffer(s: LoftyState, id: string, a: Extract<LoftyAction, { t: "offer" }>, now: number): Result {
  if (!isSeated(s, id)) return refuse(s, "not_seated");
  if (!dealsOpen(s.phase)) return refuse(s, "wrong_phase");
  if (a.to === id || !isSeated(s, a.to)) return refuse(s, "bad_partner");
  if (s.deals.some((d) => d.from === id)) return refuse(s, "offer_open");
  if (a.giveSpaces.length + a.getSpaces.length + a.giveCoins + a.getCoins === 0) return refuse(s, "empty_deal");
  const terms = { from: id, to: a.to, giveSpaces: [...a.giveSpaces], giveCoins: a.giveCoins, getSpaces: [...a.getSpaces], getCoins: a.getCoins };
  if (!canHonour(s, terms)) return refuse(s, "cant_honour");
  s.deals.push({ id: s.nextDealId++, ...terms, expiresAt: now + DEAL_MS });
  return { state: s };
}

function describe(spaces: number[], coins: number): string {
  const parts = spaces.map((i) => islandAt(i)!.name);
  if (coins > 0) parts.push(`${coins} coins`);
  return parts.length > 0 ? parts.join(" + ") : "nothing";
}

export function onAccept(s: LoftyState, id: string, dealId: number, now: number): Result {
  const d = s.deals.find((x) => x.id === dealId && x.to === id && x.expiresAt > now);
  if (!d) return refuse(s, "no_offer");
  if (!dealsOpen(s.phase)) return refuse(s, "wrong_phase");
  if (!canHonour(s, d)) {
    settle(s, d, "void");
    // Refused, but the offer is gone: not quiet, so the room saves and sends new views.
    return { state: s, rejected: "void_offer" };
  }
  for (const i of d.giveSpaces) s.owners[i] = d.to;
  for (const i of d.getSpaces) s.owners[i] = d.from;
  gain(s, d.from, d.getCoins - d.giveCoins);
  gain(s, d.to, d.giveCoins - d.getCoins);
  settle(s, d, "accepted");
  note(s, "deal", `Deal! ${nameOf(s, d.from)} trades ${describe(d.giveSpaces, d.giveCoins)} for ${nameOf(s, d.to)}'s ${describe(d.getSpaces, d.getCoins)}`, { who: d.from });
  return { state: s };
}

export function onDecline(s: LoftyState, id: string, dealId: number): Result {
  const d = s.deals.find((x) => x.id === dealId && x.to === id);
  if (!d) return refuse(s, "no_offer");
  settle(s, d, "declined");
  return { state: s };
}

export function onCancel(s: LoftyState, id: string): Result {
  const d = s.deals.find((x) => x.from === id);
  if (!d) return refuse(s, "no_offer");
  settle(s, d, "cancelled");
  return { state: s };
}

export function expireDeals(s: LoftyState, now: number): void {
  for (const d of [...s.deals]) if (d.expiresAt <= now) settle(s, d, "expired");
}

/** Every open offer (or only those a player is part of) ends as void. */
export function voidDeals(s: LoftyState, id?: string): void {
  for (const d of [...s.deals]) if (id === undefined || d.from === id || d.to === id) settle(s, d, "void");
}

export function nextDealExpiry(s: LoftyState): number | null {
  return s.deals.length > 0 ? Math.min(...s.deals.map((d) => d.expiresAt)) : null;
}
