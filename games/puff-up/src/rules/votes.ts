import type { ActionResult } from "@party/shared";
import { DEEP_CUT_MS, MAX_BREATHS, MAX_SEND_BACKS, MIN_NICE } from "./constants";
import { addTime } from "./fuse";
import { award, isSeated, turnTo } from "./turns";
import type { Answer, PuffState, Vote } from "./types";

/** More than half of the other connected players. */
export function nopesNeeded(others: number): number {
  return Math.floor(others / 2) + 1;
}

/** At least half of them, and at least 2. */
export function nicesNeeded(others: number): number {
  return Math.max(MIN_NICE, Math.ceil(others / 2));
}

/** The votes of connected players, and how many would settle it. */
export function tally(s: PuffState, a: Answer): { nope: number; nice: number; needNope: number; needNice: number } {
  const others = s.players.filter((p) => p.id !== a.playerId && s.connected[p.id]);
  const count = (v: Vote) => others.filter((p) => a.votes[p.id] === v).length;
  return { nope: count("nope"), nice: count("nice"), needNope: nopesNeeded(others.length), needNice: nicesNeeded(others.length) };
}

/** What an answer has earned its author so far. */
const worth = (a: Answer) => (a.deep ? 2 : 1);

function strike(s: PuffState, a: Answer, now: number): void {
  a.struck = true;
  a.open = false;
  award(s, a.playerId, -worth(a));
  // The answer goes either way; the puffer only swings back to someone who is there and hasn't had
  // their fill of it this round.
  const back = s.sentBack[a.playerId] ?? 0;
  if (a.playerId === s.holderId || !s.connected[a.playerId] || back >= MAX_SEND_BACKS) return;
  s.sentBack[a.playerId] = back + 1;
  turnTo(s, a.playerId, now);
}

/** Acts on an open answer's votes: struck out, a deep cut, or nothing yet. Run it whenever they may have changed. */
export function settle(s: PuffState, a: Answer, now: number): void {
  if (!a.open) return;
  const t = tally(s, a);
  if (t.nope >= t.needNope) {
    strike(s, a, now);
  } else if (!a.deep && t.nice >= t.needNice) {
    a.deep = true;
    award(s, a.playerId, 1);
    // Struck answers keep `deep`, so their extra time still counts here.
    if (s.fuse && s.answers.filter((x) => x.deep).length <= MAX_BREATHS) addTime(s.fuse, s.stage, DEEP_CUT_MS);
  }
}

export function onVote(s: PuffState, playerId: string, answerId: string, vote: Vote, now: number): ActionResult<PuffState> {
  const refuse = (rejected: string): ActionResult<PuffState> => ({ state: s, quiet: true, rejected });
  if (s.phase !== "puffing") return refuse("wrong_phase");
  if (!isSeated(s, playerId)) return refuse("not_seated");
  const a = s.answers.find((x) => x.id === answerId);
  if (!a) return refuse("no_answer");
  if (a.playerId === playerId) return refuse("own_answer");
  if (!a.open) return refuse("closed");
  if (a.votes[playerId] === vote) return refuse("same_vote");
  a.votes[playerId] = vote;
  settle(s, a, now);
  return { state: s };
}
