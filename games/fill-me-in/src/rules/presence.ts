import { beginRound, endPlay, nextTimerAt, onTimer, playDone } from "./round";
import type { FillState } from "./types";

/**
 * A seated player connected, disconnected or was kicked (reason "kicked": offline for good). Ids that
 * aren't seated (late joiners) are ignored. While paused, every change re-runs the round-start check:
 * it resumes at 3 connected, ends the game once nothing is playable, and re-arms the end-check timer.
 */
export function onPresence(s: FillState, playerId: string, connected: boolean, now: number, reason?: "kicked" | "restored"): FillState {
  if (!(playerId in s.connected) || s.kicked.includes(playerId)) return s;
  // The room doesn't run due timers first. Catch up, as onAction does: a judge who returns after
  // the crowd-pick time (but before the alarm ran) is too late, and the crowd pick stands.
  const due = nextTimerAt(s);
  if (due !== null && due <= now) s = onTimer(s, now);
  if (reason === "kicked") {
    s.kicked.push(playerId);
    connected = false;
  }
  const wasConnected = s.connected[playerId];
  s.connected[playerId] = connected;
  if (connected) s.offlineSince[playerId] = null;
  else if (wasConnected || s.offlineSince[playerId] == null) s.offlineSince[playerId] = now;
  // A restart drops everyone, one by one. Whoever hadn't played yet keeps their turn until they are back.
  s.returning = (s.returning ?? []).filter((id) => id !== playerId);
  if (reason === "restored" && wasConnected && s.phase === "play") s.returning.push(playerId);
  if (s.phase === "play" && !connected && playDone(s)) return endPlay(s, now);
  if (s.phase === "paused") return beginRound(s, now);
  return s;
}
