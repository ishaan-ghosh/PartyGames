import { countBlanks, type Viewer } from "@party/shared";
import { authorAt, bettingOn, isSeated, judgeOf, pickDeadline, promptOf } from "./round";
import type { FillState, FillView, PodiumEntry, RoundResult, StoredEntry, ViewAnswer, YouView } from "./types";

/** Phases inside a round, where the prompt, plays and bets are shown. */
const IN_ROUND = new Set<FillState["phase"]>(["play", "reveal", "pick", "score"]);

function texts(s: FillState, entries: readonly StoredEntry[]): string[] {
  return entries.map((e) => ("card" in e ? (s.cards.answers[e.card] ?? "") : e.writeIn));
}

/** Final standings: highest score first; equal scores share a place (1, 2, 2, 4). */
export function podiumOf(s: FillState): PodiumEntry[] {
  const rows = s.players.map((p) => ({ playerId: p.id, score: s.scores[p.id] ?? 0 })).sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, place: 1 + rows.filter((x) => x.score > r.score).length }));
}

function resultOf(s: FillState): RoundResult {
  const authors: Record<string, string> = {};
  for (let pos = 0; pos < s.order.length; pos++) authors[String(pos)] = authorAt(s, pos);
  const bets = Object.fromEntries(Object.entries(s.bets).map(([id, pos]) => [id, String(pos)]));
  return { winnerId: s.winner === null ? null : String(s.winner), crowd: s.crowd, authors, bets, gained: { ...s.gained } };
}

function deadlineOf(s: FillState): { deadline: number | null; deadlineMs: number | null } {
  if (s.phase === "play" && s.phaseEndsAt !== null) return { deadline: s.phaseEndsAt, deadlineMs: s.settings.playTime * 1000 };
  if (s.phase === "pick" && s.lastRevealAt !== null) {
    const deadline = pickDeadline(s);
    return { deadline, deadlineMs: deadline - s.lastRevealAt };
  }
  return { deadline: null, deadlineMs: null };
}

/**
 * The only path from state to clients (spec §6 Views). Everyone sees the round's public state. A seated
 * player also gets `you`. Authors, other players' bets and unrevealed answers stay hidden until the
 * pick, and a skipped round reveals none of them. The TV and spectators get `you: null`.
 */
export function view(s: FillState, viewer: Viewer): FillView {
  const me = viewer.kind === "player" && isSeated(s, viewer.playerId) ? viewer.playerId : null;
  const inRound = IN_ROUND.has(s.phase);
  const judgeId = s.round < s.rounds && s.phase !== "podium" && s.phase !== "over" ? judgeOf(s) : "";
  const prompt = inRound ? promptOf(s) : null;
  const revealed: ViewAnswer[] = inRound
    ? s.order.slice(0, s.revealed).map((idx, pos) => {
        const play = s.plays[idx]!;
        const answer: ViewAnswer = { id: String(pos), parts: texts(s, play.entries) };
        if (play.playerId === me) answer.mine = true;
        return answer;
      })
    : [];
  let you: YouView | null = null;
  if (me) {
    const mine = inRound ? s.plays.find((p) => p.playerId === me) : undefined;
    const bet = inRound ? s.bets[me] : undefined;
    you = {
      hand: (s.hands[me] ?? []).map((c) => ({ id: String(c), text: s.cards.answers[c] ?? "" })),
      writeInsLeft: s.writeInsLeft[me] ?? 0,
      judging: inRound && judgeId === me,
      played: mine ? texts(s, mine.entries) : null,
      bet: bet === undefined ? null : String(bet),
    };
  }
  return {
    phase: s.phase,
    paused: s.phase === "paused",
    ...deadlineOf(s),
    nextRevealAt: s.phase === "reveal" ? s.phaseEndsAt : null,
    round: Math.min(s.round + 1, Math.max(1, s.rounds)),
    rounds: s.rounds,
    judgeId,
    prompt: prompt === null ? null : { text: prompt, blanks: countBlanks(prompt) },
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: s.scores[p.id] ?? 0,
      connected: s.connected[p.id] === true,
      played: inRound && s.plays.some((x) => x.playerId === p.id),
      judge: p.id === judgeId,
    })),
    answerCount: inRound ? s.plays.length : 0,
    revealed,
    betting: inRound && bettingOn(s),
    betCount: inRound ? Object.keys(s.bets).length : 0,
    notice: s.phase === "notice" ? s.notice : null,
    result: s.phase === "score" ? resultOf(s) : null,
    podium: s.phase === "podium" ? podiumOf(s) : null,
    you,
  };
}
