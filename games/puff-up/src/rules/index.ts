import type { ActionResult, GameModule } from "@party/shared";
import { parseAction } from "./actions";
import { GAME_ID, MAX_PLAYERS, MIN_PLAYERS } from "./constants";
import { onPresence } from "./presence";
import { newGame, nextTimerAt, onAnswer, onSkip, onTimer } from "./round";
import { defaultSettings, parseSettings, publicSettings } from "./settings";
import type { PuffAction, PuffSettings, PuffState } from "./types";
import { view } from "./view";
import { onVote } from "./votes";

function route(s: PuffState, playerId: string, a: PuffAction, now: number): ActionResult<PuffState> {
  return a.t === "answer" ? onAnswer(s, playerId, a.text, now) : onVote(s, playerId, a.answerId, a.vote, now);
}

export const puffUp: GameModule<PuffState, PuffAction, PuffSettings> = {
  id: GAME_ID,
  meta: { name: "Puff Up", tagline: "Say something. Pass it on.", minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, accent: "#f5b83d" },
  defaultSettings,
  parseSettings,
  publicSettings,
  parseAction,
  setup: newGame,
  onAction(state, playerId, action, now) {
    // The room doesn't run due timers before an action, so catch up here: an answer sent after the pop
    // (but before its alarm ran) must not count.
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
  isOver: (s) => s.phase === "over",
  results: (s) =>
    s.players
      .map((p) => ({ playerId: p.id, name: p.name, score: s.scores[p.id] ?? 0 }))
      .sort((a, b) => b.score - a.score),
};

export type {
  Pack, Phase, PodiumEntry, PopResult, Pops, PuffAction, PuffSettings, PuffState, PuffView, Refusal, Speed, Stage,
  ViewAnswer, ViewPlayer, Vote, YouView,
} from "./types";
export { defaultSettings, parseSettings, type PublicPuffSettings } from "./settings";
