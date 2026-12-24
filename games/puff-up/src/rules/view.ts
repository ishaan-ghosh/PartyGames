import type { Viewer } from "@party/shared";
import { isSeated } from "./turns";
import type { PodiumEntry, PuffState, PuffView, YouView } from "./types";
import { tally } from "./votes";

/** Final standings: highest score first; equal scores share a place (1, 1, 3). */
export function podiumOf(s: PuffState): PodiumEntry[] {
  const rows = s.players.map((p) => ({ playerId: p.id, score: s.scores[p.id] ?? 0 })).sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, place: 1 + rows.filter((x) => x.score > r.score).length }));
}

/**
 * The only path from state to clients (spec §4). It must never carry when the puffer pops, nor anything
 * to work it out from: no fuse, no seed, and no time at all, not even harmless ones like the end of Ready
 * or of a vote (clients time those from the constants). view.test.ts holds it to that.
 */
export function view(s: PuffState, viewer: Viewer): PuffView {
  const inRound = s.phase === "ready" || s.phase === "puffing" || s.phase === "pop";
  let you: YouView | null = null;
  if (viewer.kind === "player" && isSeated(s, viewer.playerId)) {
    const me = viewer.playerId;
    you = {
      votes: Object.fromEntries(s.answers.flatMap((a) => (a.votes[me] ? [[a.id, a.votes[me]]] : []))),
      refused: s.refused[me] ?? null,
    };
  }
  return {
    phase: s.phase,
    round: s.round,
    pop: inRound && s.phase !== "pop" ? s.popped + 1 : Math.max(1, s.popped),
    pops: s.settings.pops,
    category: inRound ? s.category : null,
    order: inRound ? [...s.order] : [],
    holderId: inRound ? s.holderId : null,
    turn: s.turn,
    stage: s.stage,
    answers: s.answers.map((a) => ({
      id: a.id, playerId: a.playerId, text: a.text, ...tally(s, a), open: a.open, struck: a.struck, deep: a.deep,
    })),
    players: s.players.map((p) => ({ ...p, score: s.scores[p.id] ?? 0, connected: s.connected[p.id] === true })),
    result: s.phase === "pop" ? { spikedId: s.spikedId, lost: s.lost, bonusIds: [...s.bonusIds] } : null,
    podium: s.phase === "podium" ? podiumOf(s) : null,
    you,
  };
}
