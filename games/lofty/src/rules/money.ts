import { BOARD, islandAt, lanternCost, nominalFee, round5 } from "./board";
import { LIFELINE, LIFELINE_BELOW } from "./constants";
import { best, nameOf, note } from "./state";
import type { LogKind, LoftyState } from "./types";

/** Spaces a player owns, in ring order. */
export function islandsOf(s: LoftyState, id: string): number[] {
  return BOARD.flatMap((_, i) => (s.owners[i] === id ? [i] : []));
}

/** What an island counts for: its price plus what its lanterns cost. */
export function islandValue(s: LoftyState, space: number): number {
  const price = islandAt(space)?.price ?? 0;
  return price + (s.lanterns[space] ?? 0) * lanternCost(price);
}

/** Coins + island prices + lantern costs: the score. */
export function netWorth(s: LoftyState, id: string): number {
  return islandsOf(s, id).reduce((sum, i) => sum + islandValue(s, i), s.coins[id] ?? 0);
}

/** What stopping here costs a visitor right now: nothing under the storm or while an event has stopped fees. */
export function feeNow(s: LoftyState, space: number): number {
  return s.storm === space || s.calm !== null ? 0 : nominalFee(s.owners, s.lanterns, space);
}

export function gain(s: LoftyState, id: string, amount: number): void {
  s.coins[id] = (s.coins[id] ?? 0) + amount;
}

export function abandon(s: LoftyState, space: number): void {
  s.owners[space] = null;
  s.lanterns[space] = 0;
}

/** Sells lanterns (half cost), then islands (half price), cheapest first, until there are `amount` coins or nothing is left. */
function sellUp(s: LoftyState, id: string, amount: number): void {
  let lanterns = 0;
  const sold: string[] = [];
  while (s.coins[id]! < amount) {
    const mine = islandsOf(s, id);
    const cheapest = (spaces: number[]) => best(spaces, (i) => -islandAt(i)!.price);
    const lit = cheapest(mine.filter((i) => s.lanterns[i]! > 0));
    if (lit !== undefined) {
      s.lanterns[lit]! -= 1;
      gain(s, id, round5(lanternCost(islandAt(lit)!.price) / 2));
      lanterns += 1;
      continue;
    }
    const island = cheapest(mine);
    if (island === undefined) break;
    abandon(s, island);
    gain(s, id, round5(islandAt(island)!.price / 2));
    sold.push(islandAt(island)!.name);
  }
  if (lanterns > 0) sold.unshift(`${lanterns} lantern${lanterns === 1 ? "" : "s"}`);
  if (sold.length > 0) note(s, "sale", `${nameOf(s, id)} sells ${sold.join(", ")} to pay up`, { who: id });
}

/**
 * Takes a payment and gives it to `to` (null: to nobody). One a player can't cover sells what they
 * own first; anything still owed is forgiven. Ending such a payment under LIFELINE_BELOW coins earns
 * the one-time lifeline. `log` writes the payment's own line, between the sale's and the lifeline's.
 * Returns what was paid.
 */
export function charge(
  s: LoftyState,
  from: string,
  to: string | null,
  amount: number,
  log?: { kind: LogKind; space?: number; text: (paid: number) => string },
): number {
  const short = (s.coins[from] ?? 0) < amount;
  if (short) sellUp(s, from, amount);
  const paid = Math.min(s.coins[from] ?? 0, amount);
  s.coins[from] = (s.coins[from] ?? 0) - paid;
  if (to !== null) gain(s, to, paid);
  if (log) note(s, log.kind, log.text(paid), { who: from, ...(log.space === undefined ? {} : { space: log.space }) });
  if (short && s.coins[from]! < LIFELINE_BELOW && !s.lifelines.includes(from)) {
    s.lifelines.push(from);
    gain(s, from, LIFELINE);
    note(s, "lifeline", `${nameOf(s, from)} grabs a lifeline: +${LIFELINE}`, { who: from });
  }
  return paid;
}
