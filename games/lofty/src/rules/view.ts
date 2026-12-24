import type { Viewer } from "@party/shared";
import { nominalFee } from "./board";
import { posOf } from "./flight";
import { netWorth } from "./money";
import { current, isSeated, seats } from "./state";
import { buildable, moveOptions, phaseDeadline, upgradeCost } from "./turn";
import type { LoftyState, LoftyView, PodiumEntry, YouView } from "./types";

/** Final standings: highest net worth first; equal scores share a place (1, 2, 2, 4). Kicked players aren't in them. */
export function podiumOf(s: LoftyState): PodiumEntry[] {
  const rows = seats(s).map((p) => ({ playerId: p.id, score: netWorth(s, p.id) })).sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ playerId: r.playerId, place: 1 + rows.filter((x) => x.score > r.score).length, score: r.score }));
}

function youOf(s: LoftyState, id: string): YouView {
  const building = s.phase === "build" && current(s) === id;
  return {
    bid: s.phase === "auction" ? (s.bids[id] ?? null) : null,
    builds: building ? buildable(s).map((space) => ({ space, cost: upgradeCost(s, space) })) : [],
    offer: s.deals.find((d) => d.from === id) ?? null,
    incoming: s.deals.filter((d) => d.to === id),
    news: s.dealNews[id] ?? null,
  };
}

/**
 * The only path from state to clients (spec §4). Everyone sees the board, the turn and who has bid. A
 * seated player also gets `you`: their own bid and the offers they are part of. The event deck, the
 * seed, sealed bids and other players' offers stay here.
 */
export function view(s: LoftyState, viewer: Viewer): LoftyView {
  const ended = s.phase === "podium" || s.phase === "over";
  const turnId = ended ? "" : current(s);
  const deadline = phaseDeadline(s);
  const moving = s.phase === "move";
  return {
    phase: s.phase,
    paused: s.phase === "paused",
    deadline,
    deadlineMs: deadline === null ? null : deadline - s.phaseStartedAt,
    round: s.round + 1,
    rounds: s.settings.rounds,
    turnId,
    dice: s.dice,
    options: moving ? moveOptions(s) : [],
    anywhere: moving && s.freeFlight.includes(turnId),
    stormWhy: s.stormWhy,
    halfPrice: s.halfPrice,
    calm: s.calm,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: s.connected[p.id] === true,
      kicked: s.kicked.includes(p.id),
      coins: s.coins[p.id] ?? 0,
      worth: netWorth(s, p.id),
      pos: posOf(s, p.id),
      travel: s.travel[p.id] ?? 0,
      freeFlight: s.freeFlight.includes(p.id),
      bid: s.phase === "auction" && p.id in s.bids,
    })),
    spaces: s.owners.map((owner, i) => ({ owner, lanterns: s.lanterns[i]!, fee: nominalFee(s.owners, s.lanterns, i) })),
    storm: s.storm,
    lot: s.lot,
    auction: s.auction,
    lastEvent: s.lastEvent,
    log: s.log,
    podium: s.phase === "podium" ? podiumOf(s) : null,
    you: viewer.kind === "player" && isSeated(s, viewer.playerId) ? youOf(s, viewer.playerId) : null,
  };
}
