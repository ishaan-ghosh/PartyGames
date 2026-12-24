import { beginRound, onTimer } from "./round";
import { nextConnected, turnTo } from "./turns";
import type { PuffState } from "./types";
import { settle } from "./votes";

/**
 * A seated player connected, disconnected or was kicked (reason "kicked": offline for good, and out of
 * the order). Late joiners are ignored. Votes are recounted, since they are shares of who is connected.
 */
export function onPresence(s: PuffState, playerId: string, connected: boolean, now: number, reason?: "kicked"): PuffState {
  if (!(playerId in s.connected) || s.kicked.includes(playerId)) return s;
  // The room doesn't run due timers first. Without this, someone who returns after the pop (but before
  // its alarm ran) would be spiked for a pop they weren't there for.
  onTimer(s, now);
  if (connected) s.offlineSince[playerId] = null;
  else s.offlineSince[playerId] ??= now;
  s.connected[playerId] = connected;
  if (reason === "kicked") {
    const next = nextConnected(s, playerId);
    s.kicked.push(playerId);
    s.order = s.order.filter((id) => id !== playerId);
    if (s.holderId === playerId) turnTo(s, next ?? s.order[0] ?? null, now);
  }
  if (s.phase === "paused") return beginRound(s, now);
  if (s.phase === "puffing") for (const a of s.answers) settle(s, a, now);
  // The puffer may have been waiting for anyone at all to come back.
  return onTimer(s, now);
}
