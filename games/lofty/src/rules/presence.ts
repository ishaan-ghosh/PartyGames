import { MIN_CONNECTED } from "./constants";
import { voidDeals } from "./deals";
import { abandon, islandsOf } from "./money";
import { current, nameOf, note, seats } from "./state";
import { awaitsTurnPlayer, beginTurn, closeIfDone, endTurn, nextTimerAt, onTimer } from "./turn";
import type { LoftyState } from "./types";

/**
 * A seated player connected, disconnected or was kicked (reason "kicked": out for good). Ids that
 * aren't seated (late joiners) are ignored. While paused, every change re-runs the turn-start check.
 */
export function onPresence(s: LoftyState, id: string, connected: boolean, now: number, reason?: "kicked"): LoftyState {
  if (!(id in s.connected) || s.kicked.includes(id)) return s;
  // The room doesn't run due timers first. Catch up, as onAction does: someone back after their
  // time ran out (but before the alarm did) is too late.
  const due = nextTimerAt(s);
  if (due !== null && due <= now) s = onTimer(s, now);
  if (reason === "kicked") return s.phase === "over" ? s : kick(s, id, now);
  if (connected) s.offlineSince[id] = null;
  else if (s.connected[id] || s.offlineSince[id] == null) s.offlineSince[id] = now;
  s.connected[id] = connected;
  return s.phase === "paused" ? beginTurn(s, now) : s;
}

function kick(s: LoftyState, id: string, now: number): LoftyState {
  s.kicked.push(id);
  s.connected[id] = false;
  s.offlineSince[id] ??= now;
  for (const i of islandsOf(s, id)) abandon(s, i);
  voidDeals(s, id);
  delete s.bids[id];
  s.freeFlight = s.freeFlight.filter((x) => x !== id);
  if (s.calm === id) s.calm = null;
  if (s.phase === "podium") return s;
  note(s, "gone", `${nameOf(s, id)} leaves the sky`);
  // beginTurn ends the game when too few seats are left, and moves a paused game off a kicked player's turn.
  if (s.phase === "paused" || seats(s).length < MIN_CONNECTED) return beginTurn(s, now);
  if (current(s) === id && awaitsTurnPlayer(s.phase)) return endTurn(s, now);
  return closeIfDone(s, now);
}
