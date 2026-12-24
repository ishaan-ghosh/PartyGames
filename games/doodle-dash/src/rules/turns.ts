import { Rng, type ActionResult, type PlayerInfo, type Seed } from "@party/shared";
import { isLetter } from "./chars";
import { wordPool } from "./settings";
import {
  CHOOSE_MS, DRAWER_GRACE_MS, FEED_KEEP, MIN_CONNECTED, REVEAL_MS,
  type DoodleSettings, type DoodleState, type FeedItem,
} from "./types";

/** Words kept out of the choices when the word pool is exhausted and starts over. */
const RECENT_WORDS_KEPT = 10;

export function nameOf(s: DoodleState, id: string): string {
  return s.players.find((p) => p.id === id)?.name ?? "Someone";
}

export function pushFeed(s: DoodleState, item: Omit<FeedItem, "id">): void {
  s.feed.push({ id: s.nextFeedId++, ...item });
  if (s.feed.length > FEED_KEEP) s.feed.splice(0, s.feed.length - FEED_KEEP);
}

export function letterIndices(word: string): number[] {
  return [...word].flatMap((ch, i) => (isLetter(ch) ? [i] : []));
}

export function hintSchedule(word: string, start: number, durationMs: number): number[] {
  const n = letterIndices(word).length;
  const count = n >= 4 ? 2 : n >= 2 ? 1 : 0;
  return [0.5, 0.75].slice(0, count).map((f) => start + Math.round(durationMs * f));
}

export function setup(players: PlayerInfo[], settings: DoodleSettings, seed: Seed, now: number): DoodleState {
  const s: DoodleState = {
    seed,
    settings: { ...settings, customWords: [...settings.customWords] },
    players: players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar })),
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    connected: Object.fromEntries(players.map((p) => [p.id, p.connected])),
    round: 1,
    turnOrder: players.map((p) => p.id),
    turnIndex: 0,
    drawerId: "",
    phase: "choosing",
    phaseStartedAt: now,
    phaseEndsAt: now,
    choices: [],
    word: null,
    revealed: [],
    hintTimes: [],
    solvers: [],
    turnPoints: {},
    strokes: [],
    opSeq: 0,
    nextStrokeId: 1,
    openStroke: null,
    ink: 0,
    fills: 0,
    feed: [],
    nextFeedId: 1,
    usedWords: [],
    drawerGoneAt: null,
    paused: false,
  };
  return startTurn(s, now);
}

function unusedWords(pool: string[], usedWords: string[]): string[] {
  const used = new Set(usedWords.map((w) => w.toLowerCase()));
  return pool.filter((w) => !used.has(w.toLowerCase()));
}

function availableWords(s: DoodleState): string[] {
  const pool = wordPool(s.settings);
  const fresh = unusedWords(pool, s.usedWords);
  if (fresh.length >= 3) return fresh;
  // Pool exhausted: start over, but keep the most recent words out of the next choices.
  const keep = Math.max(0, Math.min(pool.length - 3, RECENT_WORDS_KEPT));
  s.usedWords = keep > 0 ? s.usedWords.slice(-keep) : [];
  return unusedWords(pool, s.usedWords);
}

export function startTurn(s: DoodleState, now: number): DoodleState {
  for (;;) {
    if (s.turnIndex >= s.turnOrder.length) {
      if (s.round >= s.settings.rounds) {
        s.phase = "over";
        s.choices = [];
        return s;
      }
      s.round += 1;
      s.turnIndex = 0;
      s.turnOrder = s.players.map((p) => p.id);
      continue;
    }
    if (s.connected[s.turnOrder[s.turnIndex]!]) break;
    s.turnIndex += 1;
  }
  const drawerId = s.turnOrder[s.turnIndex]!;
  const rng = new Rng(s.seed);
  s.choices = rng.sample(availableWords(s), 3);
  s.seed = rng.seed;
  s.drawerId = drawerId;
  s.phase = "choosing";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + CHOOSE_MS;
  s.word = null;
  s.revealed = [];
  s.hintTimes = [];
  s.solvers = [];
  s.turnPoints = {};
  s.strokes = [];
  s.opSeq += 1; // the wipe is a new stroke version, so clients behind it can tell
  s.openStroke = null;
  s.ink = 0;
  s.fills = 0;
  s.drawerGoneAt = null;
  pushFeed(s, { kind: "system", playerId: null, text: `${nameOf(s, drawerId)} is choosing a word`, audience: "all" });
  return s;
}

export function chooseWord(s: DoodleState, index: number, now: number): DoodleState {
  const word = s.choices[index];
  if (!word) return s;
  const durationMs = s.settings.drawTime * 1000;
  s.word = word;
  s.usedWords.push(word);
  s.choices = [];
  s.phase = "drawing";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + durationMs;
  s.hintTimes = hintSchedule(word, now, durationMs);
  pushFeed(s, { kind: "system", playerId: null, text: `${nameOf(s, s.drawerId)} is drawing!`, audience: "all" });
  return s;
}

export function onChoose(s: DoodleState, playerId: string, index: number, now: number): ActionResult<DoodleState> {
  if (s.phase !== "choosing") return { state: s, quiet: true, rejected: "wrong_phase" };
  if (playerId !== s.drawerId) return { state: s, quiet: true, rejected: "not_drawer" };
  if (!s.choices[index]) return { state: s, quiet: true, rejected: "bad_choice" };
  return { state: chooseWord(s, index, now) };
}

export function endTurn(s: DoodleState, now: number): DoodleState {
  const drawerPoints = Math.min(100 * s.solvers.length, 600);
  if (drawerPoints > 0) {
    s.scores[s.drawerId] = (s.scores[s.drawerId] ?? 0) + drawerPoints;
    s.turnPoints[s.drawerId] = drawerPoints;
  }
  pushFeed(s, {
    kind: "system",
    playerId: null,
    text: s.word ? `The word was "${s.word}"` : `${nameOf(s, s.drawerId)}'s turn was skipped`,
    audience: "all",
  });
  s.phase = "reveal";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + REVEAL_MS;
  s.hintTimes = [];
  s.choices = [];
  s.drawerGoneAt = null;
  return s;
}

export function connectedCount(s: DoodleState): number {
  return s.players.filter((p) => s.connected[p.id]).length;
}

/**
 * True when the turn that just ended was the last one that can be played: we're in the
 * last round and no player left to draw in it (at or after turnIndex + 1) is connected.
 * startTurn would skip them all and end the game, so there is nothing to wait for.
 */
function lastTurnPlayed(s: DoodleState): boolean {
  if (s.round < s.settings.rounds) return false;
  return s.turnOrder.slice(s.turnIndex + 1).every((id) => !s.connected[id]);
}

export function nextTurn(s: DoodleState, now: number): DoodleState {
  if (!lastTurnPlayed(s) && connectedCount(s) < MIN_CONNECTED) {
    // Wait in "reveal" until enough players are back; resumeIfReady starts the next turn.
    if (!s.paused) {
      s.paused = true;
      pushFeed(s, { kind: "system", playerId: null, text: "Waiting for players…", audience: "all" });
    }
    return s;
  }
  s.paused = false;
  s.turnIndex += 1;
  return startTurn(s, now);
}

/**
 * Leaves the between-turns pause: starts the next turn once enough players are
 * connected again, or ends the game if nothing is left to play in the final round.
 * The module's onPresence must call this after marking a player connected.
 * Returns true when the game moved on (a turn started or the game ended).
 */
export function resumeIfReady(s: DoodleState, now: number): boolean {
  if (!s.paused) return false;
  // Nothing left to play in the final round: let nextTurn end the game even if few are online.
  if (connectedCount(s) < MIN_CONNECTED && !lastTurnPlayed(s)) return false;
  nextTurn(s, now);
  return true;
}

export function allGuessed(s: DoodleState): boolean {
  const guessers = s.players.filter((p) => p.id !== s.drawerId && s.connected[p.id]);
  return guessers.length > 0 && guessers.every((p) => s.solvers.includes(p.id));
}

/** Reveal one random hidden letter, always leaving at least one hidden. */
export function revealHint(s: DoodleState): void {
  const hidden = letterIndices(s.word ?? "").filter((i) => !s.revealed.includes(i));
  if (hidden.length <= 1) return;
  const rng = new Rng(s.seed);
  s.revealed.push(rng.pick(hidden));
  s.seed = rng.seed;
}

export function nextTimerAt(s: DoodleState): number | null {
  if (s.phase === "over" || s.paused) return null;
  const times = [s.phaseEndsAt];
  if (s.phase === "drawing" && s.hintTimes.length) times.push(s.hintTimes[0]!);
  if (s.drawerGoneAt !== null && (s.phase === "choosing" || s.phase === "drawing")) {
    times.push(s.drawerGoneAt + DRAWER_GRACE_MS);
  }
  return Math.min(...times);
}

function step(s: DoodleState, now: number): DoodleState {
  const active = s.phase === "choosing" || s.phase === "drawing";
  if (active && s.drawerGoneAt !== null && now >= s.drawerGoneAt + DRAWER_GRACE_MS) return endTurn(s, now);
  if (s.phase === "choosing" && now >= s.phaseEndsAt) {
    const rng = new Rng(s.seed);
    const i = rng.int(s.choices.length);
    s.seed = rng.seed;
    return chooseWord(s, i, now);
  }
  if (s.phase === "drawing") {
    if (now >= s.phaseEndsAt) return endTurn(s, now);
    if (s.hintTimes.length && s.hintTimes[0]! <= now) {
      s.hintTimes.shift();
      revealHint(s);
      return s;
    }
  }
  if (s.phase === "reveal" && now >= s.phaseEndsAt) return nextTurn(s, now);
  return s;
}

export function onTimer(s: DoodleState, now: number): DoodleState {
  for (let guard = 0; guard < 20; guard++) {
    const at = nextTimerAt(s);
    if (at === null || at > now) break;
    s = step(s, now);
  }
  return s;
}

export function onSkip(s: DoodleState, now: number): DoodleState {
  if (s.phase === "choosing" || s.phase === "drawing") return endTurn(s, now);
  if (s.phase === "reveal") return nextTurn(s, now);
  return s;
}
