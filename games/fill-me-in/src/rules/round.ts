import { Rng, cleanText, codePoints, countBlanks, type ActionResult, type PlayerInfo, type Seed } from "@party/shared";
import {
  BET_POINTS, JUDGE_GONE_MS, MIN_ANSWERS_FOR_BETS, MIN_CONNECTED, NEXT_GUARD_MS, NOTICE_MS, PICK_MS, PODIUM_MS,
  REVEAL_STEP_MS, SCORE_MS, WIN_POINTS, WRITE_IN_MAX,
} from "./constants";
import { refillHands } from "./piles";
import type { FillSettings, FillState, NoticeKind, PlayEntry, StoredEntry } from "./types";

type Result = ActionResult<FillState>;
/** A refused action leaves the state as it was, so the room neither saves nor rebroadcasts (see GameModule). */
const refuse = (s: FillState, reason: string): Result => ({ state: s, quiet: true, rejected: reason });

// ── queries ──────────────────────────────────────────────────────────────

export function judgeOf(s: FillState, round = s.round): string {
  return s.players[round % s.players.length]!.id;
}

export function isSeated(s: FillState, id: string): boolean {
  return s.players.some((p) => p.id === id);
}

export function promptOf(s: FillState): string {
  return s.cards.prompts[s.round] ?? "";
}

/** Entries a play needs: one per blank, and one for a prompt with no blank. */
export function entriesNeeded(prompt: string): number {
  return Math.max(1, countBlanks(prompt));
}

export function connectedCount(s: FillState): number {
  return s.players.filter((p) => s.connected[p.id]).length;
}

/** Betting needs at least 3 answers (spec §2 Small rounds). */
export function bettingOn(s: FillState): boolean {
  return s.order.length >= MIN_ANSWERS_FOR_BETS;
}

/** Who wrote the answer at reveal position `pos`. */
export function authorAt(s: FillState, pos: number): string {
  return s.plays[s.order[pos]!]!.playerId;
}

// ── who is gone ──────────────────────────────────────────────────────────

/** Kicked, or offline for JUDGE_GONE_MS or more: such a judge's rounds are skipped. */
export function judgeGone(s: FillState, id: string, now: number): boolean {
  if (s.kicked.includes(id)) return true;
  const since = s.offlineSince[id];
  return !s.connected[id] && since != null && now - since >= JUDGE_GONE_MS;
}

/** Nothing playable is left: the judge of every remaining round is gone (spec §2 Pausing). */
export function nothingPlayable(s: FillState, now: number): boolean {
  for (let r = s.round; r < s.rounds; r++) if (!judgeGone(s, judgeOf(s, r), now)) return false;
  return true;
}

/** While paused: the next time an offline judge of a remaining round reaches JUDGE_GONE_MS offline, when the end check must run again. */
function nextEndCheckAt(s: FillState, now: number): number | null {
  let at: number | null = null;
  for (let r = s.round; r < s.rounds; r++) {
    const id = judgeOf(s, r);
    const since = s.offlineSince[id];
    if (s.connected[id] || s.kicked.includes(id) || since == null) continue;
    const t = since + JUDGE_GONE_MS;
    if (t > now && (at === null || t < at)) at = t;
  }
  return at;
}

/**
 * When the pick times out into a crowd pick (spec §2 Judge offline). Normally the pick deadline. While
 * the judge is offline (a kick counts), the later of last reveal + 8 s and their drop + 10 s, so the
 * last answer always gets 8 s of betting, but never after the normal deadline.
 */
export function pickDeadline(s: FillState): number {
  const normal = s.phaseEndsAt!;
  const judge = judgeOf(s);
  const since = s.offlineSince[judge];
  if (s.connected[judge] || since == null) return normal;
  return Math.min(normal, Math.max(s.lastRevealAt! + REVEAL_STEP_MS, since + JUDGE_GONE_MS));
}

// ── round flow ───────────────────────────────────────────────────────────

function clearRound(s: FillState): void {
  s.notice = null;
  s.plays = [];
  s.order = [];
  s.revealed = 0;
  s.lastRevealAt = null;
  s.bets = {};
  s.winner = null;
  s.crowd = false;
  s.gained = {};
}

function toNotice(s: FillState, kind: NoticeKind, now: number): FillState {
  s.phase = "notice";
  s.notice = kind;
  s.phaseEndsAt = now + NOTICE_MS;
  return s;
}

function toPodium(s: FillState, now: number): FillState {
  clearRound(s);
  s.phase = "podium";
  s.phaseEndsAt = now + PODIUM_MS;
  return s;
}

function toOver(s: FillState): FillState {
  s.phase = "over";
  s.phaseEndsAt = null;
  return s;
}

/**
 * Starts round `s.round`. It may instead go to the podium (no rounds left), end the game (nothing
 * playable left), pause (fewer than 3 connected), or skip the round (its judge is gone). Also
 * re-checks a paused game: call it on every presence change and end-check timer while paused.
 */
export function beginRound(s: FillState, now: number): FillState {
  s.returning = []; // whoever isn't back by now doesn't hold up the next round
  clearRound(s);
  if (s.round >= s.rounds) return toPodium(s, now);
  if (connectedCount(s) < MIN_CONNECTED) {
    // Kicked players never come back: with fewer than 3 seats left, a pause would never end.
    if (nothingPlayable(s, now) || s.players.length - s.kicked.length < MIN_CONNECTED) return toPodium(s, now);
    s.phase = "paused";
    s.phaseEndsAt = nextEndCheckAt(s, now);
    return s;
  }
  if (judgeGone(s, judgeOf(s), now)) return toNotice(s, "skipped", now);
  s.phase = "play";
  s.phaseEndsAt = now + s.settings.playTime * 1000;
  return s;
}

/** The round is done (scored, skipped or empty) and counts toward the game's length. */
export function nextRound(s: FillState, now: number): FillState {
  s.round += 1;
  return beginRound(s, now);
}

export function newGame(
  players: PlayerInfo[],
  settings: FillSettings,
  seed: Seed,
  now: number,
  cards: { prompts: string[]; answers: string[] },
): FillState {
  const byId = <T>(f: (p: PlayerInfo) => T): Record<string, T> => Object.fromEntries(players.map((p) => [p.id, f(p)]));
  const n = cards.answers.length;
  const s: FillState = {
    seed,
    cardRev: `c${seed}`,
    settings: { ...settings, decks: settings.decks === "all" ? "all" : [...settings.decks] },
    players: players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar })),
    scores: byId(() => 0),
    connected: byId((p) => p.connected),
    offlineSince: byId((p) => (p.connected ? null : now)),
    kicked: [],
    cards: { prompts: [...cards.prompts], answers: [...cards.answers] },
    promptCount: cards.prompts.length,
    answerCount: n,
    // The kept answers are already shuffled; pop() deals card 0 first.
    draw: Array.from({ length: n }, (_, i) => n - 1 - i),
    discard: [],
    hands: byId((): number[] => []),
    writeInsLeft: byId(() => settings.writeIns),
    round: 0,
    rounds: Math.min(players.length * settings.judgeTurns, cards.prompts.length),
    phase: "play",
    phaseEndsAt: null,
    notice: null,
    plays: [],
    order: [],
    revealed: 0,
    lastRevealAt: null,
    bets: {},
    winner: null,
    crowd: false,
    gained: {},
  };
  refillHands(s);
  return beginRound(s, now);
}

/** A write-in as stored: cleaned (spec §6 Write-in text), 1–80 code points, else null. */
export function cleanWriteIn(raw: string): string | null {
  const text = cleanText(raw);
  const n = codePoints(text);
  return n >= 1 && n <= WRITE_IN_MAX ? text : null;
}

/** At least one answer is in, and every non-judge player who is connected, or due back after a restart, has played. */
export function playDone(s: FillState): boolean {
  if (s.plays.length === 0) return false;
  const judge = judgeOf(s);
  const here = (id: string) => s.connected[id] || s.returning?.includes(id);
  return s.players.every((p) => p.id === judge || !here(p.id) || s.plays.some((x) => x.playerId === p.id));
}

export function onPlay(s: FillState, playerId: string, answers: PlayEntry[], now: number): Result {
  if (s.phase !== "play") return refuse(s, "wrong_phase");
  if (!isSeated(s, playerId) || s.kicked.includes(playerId)) return refuse(s, "not_seated");
  if (playerId === judgeOf(s)) return refuse(s, "is_judge");
  if (s.plays.some((p) => p.playerId === playerId)) return refuse(s, "already_played");
  if (answers.length !== entriesNeeded(promptOf(s))) return refuse(s, "bad_count");
  const hand = s.hands[playerId] ?? [];
  const used = new Set<number>();
  const entries: StoredEntry[] = [];
  let writeIns = 0;
  for (const a of answers) {
    if ("card" in a) {
      const card = Number(a.card);
      if (!hand.includes(card)) return refuse(s, "bad_card");
      if (used.has(card)) return refuse(s, "dup_card");
      used.add(card);
      entries.push({ card });
    } else {
      const text = cleanWriteIn(a.writeIn);
      if (text === null) return refuse(s, "bad_write_in");
      writeIns += 1;
      entries.push({ writeIn: text });
    }
  }
  if (writeIns > (s.writeInsLeft[playerId] ?? 0)) return refuse(s, "no_write_ins");
  // Valid: only now change anything, so every refusal above leaves the state untouched.
  s.hands[playerId] = hand.filter((c) => !used.has(c));
  s.writeInsLeft[playerId] = (s.writeInsLeft[playerId] ?? 0) - writeIns;
  s.plays.push({ playerId, entries });
  if (playDone(s)) endPlay(s, now);
  return { state: s };
}

/** Ends the play phase: "No answers", a one-answer win, or the reveal of a shuffled order. */
export function endPlay(s: FillState, now: number): FillState {
  const n = s.plays.length;
  if (n === 0) return toNotice(s, "noAnswers", now);
  const rng = new Rng(s.seed);
  s.order = rng.sample(Array.from({ length: n }, (_, i) => i), n);
  s.seed = rng.seed;
  s.revealed = 1;
  s.lastRevealAt = now;
  if (n === 1) {
    s.winner = 0;
    s.crowd = false;
    return toScore(s, now);
  }
  s.phase = "reveal";
  s.phaseEndsAt = now + REVEAL_STEP_MS;
  return s;
}

function revealNext(s: FillState, now: number): FillState {
  s.revealed += 1;
  s.lastRevealAt = now;
  if (s.revealed >= s.order.length) {
    s.phase = "pick";
    s.phaseEndsAt = now + PICK_MS;
  } else {
    s.phaseEndsAt = now + REVEAL_STEP_MS;
  }
  return s;
}

export function onReveal(s: FillState, playerId: string, now: number): Result {
  if (s.phase !== "reveal") return refuse(s, "wrong_phase");
  if (playerId !== judgeOf(s)) return refuse(s, "not_judge");
  // A Next that races the 8 s auto-reveal (sent just before the judge saw the new answer) must not
  // show a second answer at once.
  if (s.lastRevealAt !== null && now - s.lastRevealAt < NEXT_GUARD_MS) return refuse(s, "too_soon");
  return { state: revealNext(s, now) };
}

/** An answer id (reveal position) that exists this round, or null. Ids are digit strings (parseAction). */
function answerPos(s: FillState, answerId: string): number | null {
  const pos = Number(answerId);
  return Number.isInteger(pos) && pos >= 0 && pos < s.order.length ? pos : null;
}

export function onBet(s: FillState, playerId: string, answerId: string): Result {
  if (s.phase !== "reveal" && s.phase !== "pick") return refuse(s, "wrong_phase");
  if (!isSeated(s, playerId)) return refuse(s, "not_seated");
  if (playerId === judgeOf(s)) return refuse(s, "is_judge");
  if (!bettingOn(s)) return refuse(s, "no_betting");
  const pos = answerPos(s, answerId);
  if (pos === null || pos >= s.revealed) return refuse(s, "bad_answer");
  if (authorAt(s, pos) === playerId) return refuse(s, "own_answer");
  if (s.bets[playerId] === pos) return refuse(s, "same_bet"); // nothing to save or send
  s.bets[playerId] = pos;
  return { state: s };
}

export function onPick(s: FillState, playerId: string, answerId: string, now: number): Result {
  if (s.phase !== "pick") return refuse(s, "wrong_phase");
  if (playerId !== judgeOf(s)) return refuse(s, "not_judge");
  const pos = answerPos(s, answerId);
  if (pos === null) return refuse(s, "bad_answer");
  // "Pick this one" appears where Next was, so a double tap (or a Next racing the auto-reveal) would
  // pick the answer that has only just appeared, before anyone could bet on it.
  if (s.lastRevealAt !== null && now - s.lastRevealAt < NEXT_GUARD_MS) return refuse(s, "too_soon");
  s.winner = pos;
  s.crowd = false;
  return { state: toScore(s, now) };
}

/** The judge ran out of time: the most-bet answer wins, ties broken by the seeded random; no bets, no winner. */
export function crowdPick(s: FillState, now: number): FillState {
  const tally = new Map<number, number>();
  for (const pos of Object.values(s.bets)) tally.set(pos, (tally.get(pos) ?? 0) + 1);
  s.crowd = true;
  if (tally.size === 0) {
    s.winner = null;
    return toScore(s, now);
  }
  const top = Math.max(...tally.values());
  const tied = [...tally.keys()].filter((pos) => tally.get(pos) === top).sort((a, b) => a - b);
  if (tied.length === 1) {
    s.winner = tied[0]!;
  } else {
    const rng = new Rng(s.seed);
    s.winner = rng.pick(tied);
    s.seed = rng.seed;
  }
  return toScore(s, now);
}

function award(s: FillState, id: string, points: number): void {
  s.scores[id] = (s.scores[id] ?? 0) + points;
  s.gained[id] = (s.gained[id] ?? 0) + points;
}

/** Scores the round, then discards the played cards and refills hands (spec §2 Score). */
function toScore(s: FillState, now: number): FillState {
  s.gained = {};
  if (s.winner !== null) {
    award(s, authorAt(s, s.winner), WIN_POINTS);
    for (const [bettor, pos] of Object.entries(s.bets)) if (pos === s.winner) award(s, bettor, BET_POINTS);
  }
  for (const play of s.plays) for (const e of play.entries) if ("card" in e) s.discard.push(e.card);
  refillHands(s);
  s.phase = "score";
  s.phaseEndsAt = now + SCORE_MS;
  return s;
}

/** Host Skip mid-round: no points, bets void, cards back to their owners, write-ins refunded; nothing more is revealed. */
function skipRound(s: FillState, now: number): FillState {
  for (const play of s.plays) {
    for (const e of play.entries) {
      if ("card" in e) (s.hands[play.playerId] ??= []).push(e.card);
      else s.writeInsLeft[play.playerId] = (s.writeInsLeft[play.playerId] ?? 0) + 1;
    }
  }
  clearRound(s);
  return toNotice(s, "skipped", now);
}

/** Host Skip (spec §2 Host Skip). Does nothing while paused. */
export function onSkip(s: FillState, now: number): FillState {
  switch (s.phase) {
    case "play":
    case "reveal":
    case "pick":
      return skipRound(s, now);
    case "score":
    case "notice":
      return nextRound(s, now);
    case "podium":
      return toOver(s);
    default:
      return s;
  }
}

// ── timers ───────────────────────────────────────────────────────────────

export function nextTimerAt(s: FillState): number | null {
  if (s.phase === "over") return null;
  if (s.phase === "pick") return pickDeadline(s);
  return s.phaseEndsAt;
}

function step(s: FillState, now: number): FillState {
  switch (s.phase) {
    case "play":
      return endPlay(s, now);
    case "reveal":
      return revealNext(s, now);
    case "pick":
      return crowdPick(s, now);
    case "score":
    case "notice":
      return nextRound(s, now);
    case "podium":
      return toOver(s);
    case "paused":
      return beginRound(s, now);
    default:
      return s;
  }
}

/** Runs every step that is due at `now`, in order. */
export function onTimer(s: FillState, now: number): FillState {
  for (let guard = 0; guard < 64; guard++) {
    const at = nextTimerAt(s);
    if (at === null || at > now) break;
    s = step(s, now);
  }
  return s;
}
