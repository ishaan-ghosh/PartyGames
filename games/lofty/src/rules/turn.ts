import { Rng, type PlayerInfo, type Seed } from "@party/shared";
import { BOARD, MARKET, SPACES, islandAt, lanternCost, round5, stepsBetween } from "./board";
import {
  AUCTION_MS, BIDS_MS, BUILD_MS, HOME_STOP, MAX_DRIFT, MAX_LANTERNS, MIN_BID, MIN_CONNECTED, MOVE_MS, OFFER_MS, OFFLINE_MS,
  DROP_GRACE_MS, PODIUM_MS, ROLL_MS, START_COINS, STORM_MS,
} from "./constants";
import { expireDeals, nextDealExpiry, voidDeals } from "./deals";
import { drawEvent, moveStorm, shuffledDeck, type Follow } from "./events";
import { fly, moveOptions, posOf } from "./flight";
import { charge, feeNow, gain, islandsOf } from "./money";
import { current, isSeated, nameOf, note, refuse, seats, seatsFrom, type Result } from "./state";
import type { LoftySettings, LoftyState, Phase, StormWhy } from "./types";

export { moveOptions, posOf } from "./flight";

// ── phases and deadlines ─────────────────────────────────────────────────

/** Phases where the game waits for the player on turn. */
const TURN_DECISIONS = new Set<Phase>(["roll", "move", "storm", "offer", "build"]);
export const awaitsTurnPlayer = (phase: Phase): boolean => TURN_DECISIONS.has(phase);

function enter(s: LoftyState, phase: Phase, ms: number | null, now: number): LoftyState {
  s.phase = phase;
  s.phaseStartedAt = now;
  s.phaseEndsAt = ms === null ? null : now + ms;
  return s;
}

/** Like enter, for a decision: the quick pace halves its timer. */
function ask(s: LoftyState, phase: Phase, ms: number, now: number): LoftyState {
  return enter(s, phase, s.settings.pace === "quick" ? ms / 2 : ms, now);
}

/** When an offline player's current decision times out: OFFLINE_MS after it started, or DROP_GRACE_MS after they dropped if that is later. */
function offlineDeadline(s: LoftyState, id: string): number {
  return Math.max(s.phaseStartedAt + OFFLINE_MS, (s.offlineSince[id] ?? -Infinity) + DROP_GRACE_MS);
}

/**
 * When the current phase moves on by itself. An offline player on turn has until offlineDeadline.
 * An auction ends once every bid is in; players who dropped without bidding are waited for only
 * DROP_GRACE_MS after the drop, so a reload doesn't cost anyone their bid and nobody long gone holds the game up.
 */
export function phaseDeadline(s: LoftyState): number | null {
  if (s.phaseEndsAt === null) return null;
  if (TURN_DECISIONS.has(s.phase)) {
    const id = current(s);
    return s.connected[id] ? s.phaseEndsAt : Math.min(s.phaseEndsAt, offlineDeadline(s, id));
  }
  if (s.phase === "auction") {
    const waiting = seats(s).filter((p) => !(p.id in s.bids));
    if (waiting.some((p) => s.connected[p.id])) return s.phaseEndsAt;
    const lastDrop = Math.max(...waiting.map((p) => (s.offlineSince[p.id] ?? s.phaseStartedAt) + DROP_GRACE_MS), s.phaseStartedAt);
    return Math.min(s.phaseEndsAt, lastDrop);
  }
  return s.phaseEndsAt;
}

export function nextTimerAt(s: LoftyState): number | null {
  if (s.phase === "over") return null;
  const times = [phaseDeadline(s), nextDealExpiry(s)].filter((t) => t !== null);
  return times.length > 0 ? Math.min(...times) : null;
}

/** The current step's timeout choice. Host Skip uses it too. */
function step(s: LoftyState, now: number): LoftyState {
  switch (s.phase) {
    case "roll":
      return rollDice(s, now);
    case "move":
      return takeOff(s, moveOptions(s).at(-1)!.to, now); // the sum
    case "storm":
      return afterStorm(s, now);
    case "offer":
      return startAuction(s, s.lot!, now);
    case "auction":
      return closeAuction(s, now);
    case "bids":
      return toBuild(s, now);
    case "build":
      return endTurn(s, now);
    case "podium":
      return enter(s, "over", null, now);
    default:
      return s;
  }
}

/** Runs everything that is due at `now`. */
export function onTimer(s: LoftyState, now: number): LoftyState {
  for (let guard = 0; guard < 64; guard++) {
    expireDeals(s, now);
    const at = phaseDeadline(s);
    if (at === null || at > now) break;
    s = step(s, now);
  }
  return s;
}

/** Host Skip: the current step's timeout choice, at once. Does nothing while paused. */
export function onSkip(s: LoftyState, now: number): LoftyState {
  return s.phase === "paused" ? s : step(s, now);
}

// ── setup and turn order ─────────────────────────────────────────────────

export function newGame(players: PlayerInfo[], settings: LoftySettings, seed: Seed, now: number): LoftyState {
  const byId = <T>(f: (p: PlayerInfo) => T): Record<string, T> => Object.fromEntries(players.map((p) => [p.id, f(p)]));
  const rng = new Rng(seed);
  const deck = shuffledDeck(rng);
  const s: LoftyState = {
    seed: rng.seed,
    settings: { ...settings },
    players: players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar })),
    connected: byId((p) => p.connected),
    offlineSince: byId((p) => (p.connected ? null : now)),
    kicked: [],
    coins: byId(() => START_COINS),
    travel: byId(() => 0),
    owners: BOARD.map(() => null),
    lanterns: BOARD.map(() => 0),
    storm: MARKET,
    round: 0,
    turn: 0,
    phase: "roll",
    phaseStartedAt: now,
    phaseEndsAt: null,
    dice: null,
    stormWhy: null,
    freeFlight: [],
    halfPrice: false,
    calm: null,
    lot: null,
    bids: {},
    auction: null,
    deck,
    lastEvent: null,
    deals: [],
    dealNews: {},
    lifelines: [],
    log: [],
    nextId: 1,
    nextDealId: 1,
  };
  return beginTurn(s, now);
}

function toPodium(s: LoftyState, now: number): LoftyState {
  clearTurn(s);
  voidDeals(s);
  s.calm = null;
  note(s, "end", "That's the game!");
  return enter(s, "podium", PODIUM_MS, now);
}

function clearTurn(s: LoftyState): void {
  s.dice = null;
  s.stormWhy = null;
  s.halfPrice = false;
  s.lot = null;
  s.bids = {};
  s.auction = null;
}

/**
 * Starts the turn of players[s.turn]. It may instead end the game (fewer than 2 seats left), pass a
 * kicked player's turn on, or pause. Also call it on every presence change while paused.
 */
export function beginTurn(s: LoftyState, now: number): LoftyState {
  clearTurn(s);
  const left = seats(s);
  if (left.length < MIN_CONNECTED) return toPodium(s, now);
  const id = current(s);
  if (s.kicked.includes(id)) return endTurn(s, now);
  if (left.filter((p) => s.connected[p.id]).length < MIN_CONNECTED) return enter(s, "paused", null, now);
  if (s.calm === id) s.calm = null;
  return ask(s, "roll", ROLL_MS, now);
}

/** Passes the turn on. After the last player: the storm drifts and the next round starts, or the game ends. */
export function endTurn(s: LoftyState, now: number): LoftyState {
  const next = s.players.findIndex((p, i) => i > s.turn && !s.kicked.includes(p.id));
  if (next >= 0) {
    s.turn = next;
    return beginTurn(s, now);
  }
  if (s.round + 1 >= s.settings.rounds || seats(s).length === 0) return toPodium(s, now);
  s.round += 1;
  const rng = new Rng(s.seed);
  const to = (s.storm + 1 + rng.int(MAX_DRIFT)) % SPACES;
  s.seed = rng.seed;
  note(s, "round", `Round ${s.round + 1} of ${s.settings.rounds}`);
  moveStorm(s, to, `The storm drifts to ${BOARD[to]!.name}`);
  s.turn = s.players.findIndex((p) => !s.kicked.includes(p.id));
  return beginTurn(s, now);
}

/** Why the player on turn's action is refused now, or null. */
function notNow(s: LoftyState, id: string, phase: Phase): string | null {
  if (s.phase !== phase) return "wrong_phase";
  return id === current(s) ? null : "not_your_turn";
}

// ── roll and move ────────────────────────────────────────────────────────

function rollDice(s: LoftyState, now: number): LoftyState {
  const rng = new Rng(s.seed);
  s.dice = [rng.int(6) + 1, rng.int(6) + 1];
  s.seed = rng.seed;
  return ask(s, "move", MOVE_MS, now);
}

export function onRoll(s: LoftyState, id: string, now: number): Result {
  const no = notNow(s, id, "roll");
  return no ? refuse(s, no) : { state: rollDice(s, now) };
}

/** Flies the player on turn to `to`. Doubles then ask where to put the storm; otherwise they land. */
function takeOff(s: LoftyState, to: number, now: number): LoftyState {
  const id = current(s);
  s.freeFlight = s.freeFlight.filter((x) => x !== id);
  note(s, "move", `${nameOf(s, id)} flies to ${BOARD[to]!.name}`, { who: id, space: to });
  fly(s, id, stepsBetween(posOf(s, id), to));
  const [a, b] = s.dice!;
  return a === b ? askStorm(s, "doubles", now) : land(s, now);
}

export function onMove(s: LoftyState, id: string, to: number, now: number): Result {
  const no = notNow(s, id, "move");
  if (no) return refuse(s, no);
  const anywhere = s.freeFlight.includes(id) && to !== posOf(s, id);
  if (!anywhere && !moveOptions(s).some((o) => o.to === to)) return refuse(s, "bad_move");
  return { state: takeOff(s, to, now) };
}

// ── the storm ────────────────────────────────────────────────────────────

function askStorm(s: LoftyState, why: StormWhy, now: number): LoftyState {
  s.stormWhy = why;
  return ask(s, "storm", STORM_MS, now);
}

function afterStorm(s: LoftyState, now: number): LoftyState {
  const why = s.stormWhy;
  s.stormWhy = null;
  return why === "doubles" ? land(s, now) : toBuild(s, now);
}

export function onStorm(s: LoftyState, id: string, space: number, now: number): Result {
  const no = notNow(s, id, "storm");
  if (no) return refuse(s, no);
  if (space !== s.storm) moveStorm(s, space, `${nameOf(s, id)} sends the storm to ${BOARD[space]!.name}`);
  return { state: afterStorm(s, now) };
}

// ── landing ──────────────────────────────────────────────────────────────

function follow(s: LoftyState, f: Follow, now: number): LoftyState {
  switch (f.then) {
    case "land":
      return land(s, now);
    case "storm":
      return askStorm(s, "event", now);
    case "auction":
      return startAuction(s, f.space, now);
    case "build":
      return toBuild(s, now);
  }
}

/** Resolves the stop on the space the player on turn is at. */
export function land(s: LoftyState, now: number): LoftyState {
  const id = current(s);
  const at = posOf(s, id);
  const space = BOARD[at]!;
  switch (space.kind) {
    case "home":
      gain(s, id, HOME_STOP);
      note(s, "home", `${nameOf(s, id)} stops at Home Harbor: +${HOME_STOP}`, { who: id, space: at });
      return toBuild(s, now);
    case "gust":
      return follow(s, drawEvent(s, id), now);
    case "skyport":
      if (!s.freeFlight.includes(id)) s.freeFlight.push(id);
      return toBuild(s, now);
    case "market":
      s.halfPrice = true;
      return toBuild(s, now);
    case "eye":
      return askStorm(s, "eye", now);
    case "island": {
      const owner = s.owners[at] ?? null;
      if (owner === null) {
        if (s.coins[id]! < space.price) return startAuction(s, at, now);
        s.lot = at;
        return ask(s, "offer", OFFER_MS, now);
      }
      if (owner !== id) payFee(s, id, owner, at);
      return toBuild(s, now);
    }
  }
}

function payFee(s: LoftyState, id: string, owner: string, at: number): void {
  const fee = feeNow(s, at);
  const name = BOARD[at]!.name;
  if (fee === 0) {
    const why = s.storm === at ? "thanks to the storm" : "while the collectors nap";
    note(s, "nofee", `${nameOf(s, id)} docks free at ${name} ${why}`, { who: id, space: at });
    return;
  }
  charge(s, id, owner, fee, {
    kind: "fee",
    space: at,
    text: (paid) => `${nameOf(s, id)} pays ${nameOf(s, owner)} ${paid}${paid < fee ? ` of ${fee}` : ""} at ${name}`,
  });
}

/** Puts an island in a player's hands, with no lanterns yet, for this price. */
function sell(s: LoftyState, space: number, id: string, price: number): void {
  gain(s, id, -price);
  s.owners[space] = id;
  s.lanterns[space] = 0;
}

export function onBuy(s: LoftyState, id: string, now: number): Result {
  const no = notNow(s, id, "offer");
  if (no) return refuse(s, no);
  const { name, price } = islandAt(s.lot!)!;
  if (s.coins[id]! < price) return refuse(s, "cant_afford"); // a deal since landing spent it
  sell(s, s.lot!, id, price);
  note(s, "buy", `${nameOf(s, id)} buys ${name} for ${price}`, { who: id, space: s.lot! });
  return { state: toBuild(s, now) };
}

export function onPass(s: LoftyState, id: string, now: number): Result {
  const no = notNow(s, id, "offer");
  return no ? refuse(s, no) : { state: startAuction(s, s.lot!, now) };
}

// ── auction ──────────────────────────────────────────────────────────────

export function startAuction(s: LoftyState, space: number, now: number): LoftyState {
  s.lot = space;
  s.bids = {};
  return ask(s, "auction", AUCTION_MS, now);
}

export function onBid(s: LoftyState, id: string, lot: number, amount: number, now: number): Result {
  if (s.phase !== "auction") return refuse(s, "wrong_phase");
  if (!isSeated(s, id)) return refuse(s, "not_seated");
  if (lot !== s.lot) return refuse(s, "wrong_lot");
  if (id in s.bids) return refuse(s, "already_bid");
  if (amount !== 0 && (amount < MIN_BID || amount > s.coins[id]!)) return refuse(s, "bad_bid");
  s.bids[id] = amount;
  return { state: closeIfDone(s, now) };
}

/** Closes the auction if nobody is left to wait for: after a bid or a kick. */
export function closeIfDone(s: LoftyState, now: number): LoftyState {
  return s.phase === "auction" && phaseDeadline(s)! <= now ? closeAuction(s, now) : s;
}

function closeAuction(s: LoftyState, now: number): LoftyState {
  const space = s.lot!;
  // Turn order from the lander, then a stable sort: the first of equal bids wins ties.
  const bids = seatsFrom(s, current(s))
    .map((p) => ({ playerId: p.id, amount: s.bids[p.id] ?? 0 }))
    .sort((a, b) => b.amount - a.amount);
  const top = bids[0];
  const won = top !== undefined && top.amount > 0;
  const name = BOARD[space]!.name;
  if (won) {
    sell(s, space, top.playerId, top.amount);
    note(s, "auction", `${nameOf(s, top.playerId)} wins ${name} for ${top.amount}`, { who: top.playerId, space });
  } else {
    note(s, "unsold", `Nobody bids on ${name}`, { space });
  }
  s.bids = {};
  s.auction = { space, bids, winnerId: won ? top.playerId : null, price: won ? top.amount : 0 };
  return enter(s, "bids", BIDS_MS, now);
}

// ── build ────────────────────────────────────────────────────────────────

export function upgradeCost(s: LoftyState, space: number): number {
  const full = lanternCost(islandAt(space)!.price);
  return s.halfPrice ? round5(full / 2) : full;
}

/** Islands the player on turn could add a lantern to right now. */
export function buildable(s: LoftyState): number[] {
  const id = current(s);
  return islandsOf(s, id).filter((i) => s.lanterns[i]! < MAX_LANTERNS && upgradeCost(s, i) <= s.coins[id]!);
}

function toBuild(s: LoftyState, now: number): LoftyState {
  s.lot = null;
  s.auction = null;
  if (s.kicked.includes(current(s)) || buildable(s).length === 0) return endTurn(s, now);
  return ask(s, "build", BUILD_MS, now);
}

export function onBuild(s: LoftyState, id: string, space: number, now: number): Result {
  const no = notNow(s, id, "build");
  if (no) return refuse(s, no);
  if (s.owners[space] !== id) return refuse(s, "not_yours");
  if (s.lanterns[space]! >= MAX_LANTERNS) return refuse(s, "full");
  const cost = upgradeCost(s, space);
  if (cost > s.coins[id]!) return refuse(s, "cant_afford");
  gain(s, id, -cost);
  s.lanterns[space]! += 1;
  note(s, "build", `${nameOf(s, id)} lights a lantern on ${BOARD[space]!.name}`, { who: id, space });
  return { state: endTurn(s, now) };
}

export function onDone(s: LoftyState, id: string, now: number): Result {
  const no = notNow(s, id, "build");
  return no ? refuse(s, no) : { state: endTurn(s, now) };
}
