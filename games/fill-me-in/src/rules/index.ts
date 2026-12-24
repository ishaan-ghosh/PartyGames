import { Rng, type ActionResult, type GameModule } from "@party/shared";
import { parseAction } from "./actions";
import { checkContent, keepCards, roundsFor } from "./cards";
import { GAME_ID, MAX_PLAYERS, MIN_PLAYERS } from "./constants";
import { onPresence } from "./presence";
import { newGame, nextTimerAt, onBet, onPick, onPlay, onReveal, onSkip, onTimer } from "./round";
import { joinSave, splitSave } from "./save";
import { defaultSettings, parseSettings } from "./settings";
import type { FillAction, FillSettings, FillState } from "./types";
import { view } from "./view";

function route(s: FillState, playerId: string, a: FillAction, now: number): ActionResult<FillState> {
  switch (a.t) {
    case "play":
      return onPlay(s, playerId, a.answers, now);
    case "reveal":
      return onReveal(s, playerId, now);
    case "bet":
      return onBet(s, playerId, a.answerId);
    case "pick":
      return onPick(s, playerId, a.answerId, now);
  }
}

export const fillMeIn: GameModule<FillState, FillAction, FillSettings> = {
  id: GAME_ID,
  meta: { name: "Fill Me In", tagline: "Fill the blank. Read the room.", minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, accent: "#e53170" },
  defaultSettings,
  parseSettings,
  parseAction,
  content: {
    request: (settings) => ({ decks: settings.decks === "all" ? "all" : [...settings.decks] }),
    check: checkContent,
  },
  setup(players, settings, seed, now, content) {
    const rng = new Rng(seed);
    const cards = keepCards(content ?? { decks: [] }, players.length, roundsFor(players.length, settings), rng);
    return newGame(players, settings, rng.seed, now, cards);
  },
  onAction(state, playerId, action, now) {
    // The room doesn't run due timers before an action, so catch up here (spec §2 Timers): a play,
    // bet or pick that arrives after its deadline is refused or handled as the timeout would handle it.
    const due = nextTimerAt(state);
    const caughtUp = due !== null && due <= now;
    if (caughtUp) state = onTimer(state, now);
    const r = route(state, playerId, action, now);
    // If time moved the game on, the room must rebroadcast even for a refused action.
    return caughtUp ? { ...r, quiet: false } : r;
  },
  onTimer,
  nextTimerAt,
  onPresence,
  onSkip,
  view,
  splitSave,
  joinSave,
  isOver: (s) => s.phase === "over",
  results: (s) =>
    s.players
      .map((p) => ({ playerId: p.id, name: p.name, score: s.scores[p.id] ?? 0 }))
      .sort((a, b) => b.score - a.score),
};

export type {
  FillAction, FillPlayer, FillSettings, FillState, FillView, JudgeTurns, NoticeKind, Phase, PlayEntry,
  PlayTime, PodiumEntry, RoundResult, ViewAnswer, ViewPlayer, WriteIns, YouView,
} from "./types";
export { fillPrompt, filledText, type Segment } from "./display";
export { defaultSettings, parseSettings } from "./settings";
export * from "./constants";
