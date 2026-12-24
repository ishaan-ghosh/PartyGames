import { Rng, cleanText, codePoints, type ActionResult, type PlayerInfo, type Seed } from "@party/shared";
import { categoryPool } from "./categories";
import {
  ANSWER_BURN, ANSWER_MAX, AWAY_MS, BONUS_ANSWERS, MAX_ANSWERS, MIN_CONNECTED, PODIUM_MS, POP_MS, READY_MS, SPIKE_POINTS, VOTE_MS,
} from "./constants";
import { lightFuse, setLeft } from "./fuse";
import { sameAnswer } from "./match";
import { award, nextConnected, turnTo } from "./turns";
import type { PuffSettings, PuffState, Stage } from "./types";

// ── rounds ───────────────────────────────────────────────────────────────

export function newGame(players: PlayerInfo[], settings: PuffSettings, seed: Seed, now: number): PuffState {
  const byId = <T>(f: (p: PlayerInfo) => T): Record<string, T> => Object.fromEntries(players.map((p) => [p.id, f(p)]));
  const s: PuffState = {
    seed,
    settings: structuredClone(settings),
    players: players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar })),
    scores: byId(() => 0),
    connected: byId((p) => p.connected),
    offlineSince: byId((p) => (p.connected ? null : now)),
    kicked: [],
    deck: [],
    category: "",
    round: 0,
    popped: 0,
    phase: "paused",
    phaseEndsAt: null,
    fuse: null,
    stage: 0,
    order: [],
    holderId: null,
    turn: 0,
    answers: [],
    nextAnswerId: 1,
    sentBack: {},
    refused: {},
    spikedId: null,
    lost: 0,
    bonusIds: [],
  };
  return beginRound(s, now);
}

/** The next category. The deck is only reshuffled once it is empty, and then the last one doesn't come straight back. */
function drawCategory(s: PuffState, rng: Rng): void {
  const pool = categoryPool(s.settings);
  if (s.deck.length === 0) {
    s.deck = rng.sample(pool.map((_, i) => i), pool.length);
    const top = s.deck.length - 1;
    if (pool[s.deck[top]!] === s.category) [s.deck[0], s.deck[top]] = [s.deck[top]!, s.deck[0]!];
  }
  // The fallback only matters if a deploy shortened a pack while this game was running.
  s.category = pool[s.deck.pop()!] ?? pool[0]!;
}

/**
 * Starts the next round. It may instead go to the podium (that was the last pop, or kicks left too few
 * seats to ever go on) or pause (fewer than 2 connected). Also re-checks a paused game.
 */
export function beginRound(s: PuffState, now: number): PuffState {
  const seats = s.players.filter((p) => !s.kicked.includes(p.id)).map((p) => p.id);
  const over = s.popped >= s.settings.pops || seats.length < MIN_CONNECTED;
  const paused = !over && seats.filter((id) => s.connected[id]).length < MIN_CONNECTED;
  Object.assign(s, { answers: [], sentBack: {}, refused: {}, fuse: null, stage: 0 } satisfies Partial<PuffState>);
  if (over || paused) {
    s.phase = over ? "podium" : "paused";
    s.phaseEndsAt = over ? now + PODIUM_MS : null;
    return s;
  }
  const rng = new Rng(s.seed);
  drawCategory(s, rng);
  const shuffled = rng.sample(seats, seats.length);
  s.seed = rng.seed;
  const spiked = s.spikedId !== null && s.connected[s.spikedId] ? shuffled.indexOf(s.spikedId) : -1;
  const first = spiked >= 0 ? spiked : shuffled.findIndex((id) => s.connected[id]);
  s.order = [...shuffled.slice(first), ...shuffled.slice(0, first)];
  s.round += 1;
  s.phase = "ready";
  s.phaseEndsAt = now + READY_MS;
  turnTo(s, s.order[0]!, now);
  return s;
}

function startPuffing(s: PuffState, now: number): void {
  s.phase = "puffing";
  s.phaseEndsAt = null;
  const rng = new Rng(s.seed);
  s.fuse = lightFuse(rng, s.settings.speed, now);
  s.seed = rng.seed;
}

function pop(s: PuffState, now: number): void {
  // Nobody is spiked while offline.
  s.spikedId = s.holderId !== null && s.connected[s.holderId] ? s.holderId : null;
  s.lost = s.spikedId === null ? 0 : Math.min(SPIKE_POINTS, s.scores[s.spikedId] ?? 0);
  if (s.spikedId !== null) award(s, s.spikedId, -s.lost);
  const standing = (id: string) => s.answers.filter((a) => a.playerId === id && !a.struck).length;
  s.bonusIds = s.players.map((p) => p.id).filter((id) => standing(id) >= BONUS_ANSWERS);
  for (const id of s.bonusIds) award(s, id, 1);
  for (const a of s.answers) a.open = false;
  s.popped += 1;
  s.phase = "pop";
  s.phaseEndsAt = now + POP_MS;
  s.fuse = null;
  s.stage = 0;
}

// ── answers ──────────────────────────────────────────────────────────────

/** A letter, number, mark or emoji, but not the letters and symbols that are drawn as nothing. */
const VISIBLE = /(?![\u115f\u1160\u2800\u3164\uffa0])[\p{L}\p{N}\p{P}\p{S}]/u;

export function onAnswer(s: PuffState, playerId: string, raw: string, now: number): ActionResult<PuffState> {
  const refuse = (rejected: string): ActionResult<PuffState> => ({ state: s, quiet: true, rejected });
  if (s.phase !== "puffing" || !s.fuse) return refuse("wrong_phase");
  if (playerId !== s.holderId) return refuse("not_your_turn");
  const text = cleanText(raw);
  if (!VISIBLE.test(text)) return refuse("empty");
  if (codePoints(text) > ANSWER_MAX) return refuse("too_long");
  if (s.answers.length >= MAX_ANSWERS) return refuse("too_many");
  const said = s.answers.find((a) => sameAnswer(a.text, text));
  if (said) {
    // Not quiet: the player's own view now says why.
    s.refused[playerId] = { text, match: said.text, struck: said.struck, n: (s.refused[playerId]?.n ?? 0) + 1 };
    return { state: s, rejected: "already_said" };
  }
  delete s.refused[playerId];
  s.answers.push({
    id: String(s.nextAnswerId++), playerId, text, votes: {}, open: true, openUntil: now + VOTE_MS, struck: false, deep: false,
  });
  award(s, playerId, 1);
  setLeft(s.fuse, s.stage, now, (s.fuse.popAt - now) * ANSWER_BURN);
  // Alone for now (everyone else dropped): the puffer stays.
  turnTo(s, nextConnected(s, playerId) ?? playerId, now);
  return { state: s };
}

/** Host Skip (spec §2 Dropping out). Does nothing while paused. */
export function onSkip(s: PuffState, now: number): PuffState {
  switch (s.phase) {
    case "ready":
    case "puffing":
    case "pop":
      return beginRound(s, now);
    case "podium":
      return toOver(s);
    default:
      return s;
  }
}

function toOver(s: PuffState): PuffState {
  s.phase = "over";
  s.phaseEndsAt = null;
  return s;
}

// ── timers ───────────────────────────────────────────────────────────────

/** Everything that is due to happen by itself, and when. */
function dueSteps(s: PuffState): { at: number; run: (now: number) => void }[] {
  const steps: { at: number; run: (now: number) => void }[] = [];
  if (s.phaseEndsAt !== null) {
    const at = s.phaseEndsAt;
    if (s.phase === "ready") steps.push({ at, run: (now) => startPuffing(s, now) });
    else if (s.phase === "pop") steps.push({ at, run: (now) => beginRound(s, now) });
    else if (s.phase === "podium") steps.push({ at, run: () => toOver(s) });
  }
  if ((s.phase === "ready" || s.phase === "puffing") && s.holderId !== null) {
    const since = s.offlineSince[s.holderId];
    const next = nextConnected(s, s.holderId);
    if (since != null && next !== null) steps.push({ at: since + AWAY_MS, run: (now) => turnTo(s, next, now) });
  }
  if (s.phase === "puffing" && s.fuse) {
    const mark = s.fuse.marks[s.stage];
    if (mark !== undefined) steps.push({ at: mark, run: () => void (s.stage = (s.stage + 1) as Stage) });
    for (const a of s.answers) if (a.open) steps.push({ at: a.openUntil, run: () => void (a.open = false) });
    steps.push({ at: s.fuse.popAt, run: (now) => pop(s, now) });
  }
  return steps;
}

export function nextTimerAt(s: PuffState): number | null {
  const steps = dueSteps(s);
  return steps.length > 0 ? Math.min(...steps.map((x) => x.at)) : null;
}

/** Runs every step that is due at `now`, in the order they were due. */
export function onTimer(s: PuffState, now: number): PuffState {
  // The bound is a safety net: a round has at most a few hundred answers to close.
  for (let guard = 0; guard < 1_000; guard++) {
    const next = dueSteps(s).sort((a, b) => a.at - b.at)[0];
    if (!next || next.at > now) break;
    next.run(now);
  }
  return s;
}
