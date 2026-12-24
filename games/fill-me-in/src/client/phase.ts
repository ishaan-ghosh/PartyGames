import type { FillView, Phase } from "../rules/types";

/**
 * The countdown phones and the TV show: play and pick only, from the view's deadline. In pick the
 * deadline is the crowd-pick time while the judge is offline, so it can differ from the normal one.
 */
export function timerFor(v: FillView): { endsAt: number; totalMs: number } | null {
  if (v.phase !== "play" && v.phase !== "pick") return null;
  if (v.deadline === null || v.deadlineMs === null) return null;
  return { endsAt: v.deadline, totalMs: v.deadlineMs };
}

export type FillCue = "card" | "pop" | "fanfare";

/** What useFillSounds compares between two views. */
export interface SoundSnap {
  phase: Phase;
  round: number;
  revealed: number;
  played: Record<string, boolean>;
  /** The viewer's own play is in (`you.played`); the view doesn't carry the viewer's id. */
  ownPlayed: boolean;
  winnerId: string | null;
}

export function soundSnap(v: FillView): SoundSnap {
  return {
    phase: v.phase,
    round: v.round,
    revealed: v.revealed.length,
    played: Object.fromEntries(v.players.map((p) => [p.id, p.played])),
    ownPlayed: v.you?.played != null,
    winnerId: v.result?.winnerId ?? null,
  };
}

/**
 * The effects to play for a change of view. A new round resets the lists, so it plays nothing.
 * Your own play also flips your `played` flag; that one is subtracted because you tapped it
 * yourself, so "card" means someone else played.
 */
export function soundCues(prev: SoundSnap, next: SoundSnap): FillCue[] {
  if (next.round !== prev.round) return [];
  const cues: FillCue[] = [];
  let flips = 0;
  for (const [id, played] of Object.entries(next.played)) {
    if (played && prev.played[id] === false) flips++;
  }
  if (!prev.ownPlayed && next.ownPlayed) flips--;
  if (flips > 0) cues.push("card");
  if (next.revealed > prev.revealed) cues.push("pop");
  if (prev.phase !== "score" && next.phase === "score" && next.winnerId !== null) cues.push("fanfare");
  return cues;
}
