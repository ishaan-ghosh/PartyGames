import type { ActionResult, GameModule } from "@party/shared";
import { parseAction } from "./actions";
import { GAME_ID, MAX_PLAYERS, MIN_PLAYERS } from "./constants";
import { onAccept, onCancel, onDecline, onOffer } from "./deals";
import { nameOf } from "./state";
import { onPresence } from "./presence";
import { defaultSettings, parseSettings } from "./settings";
import { newGame, nextTimerAt, onBid, onBuild, onBuy, onDone, onMove, onPass, onRoll, onSkip, onStorm, onTimer } from "./turn";
import type { LoftyAction, LoftySettings, LoftyState } from "./types";
import { podiumOf, view } from "./view";

function route(s: LoftyState, id: string, a: LoftyAction, now: number): ActionResult<LoftyState> {
  switch (a.t) {
    case "roll":
      return onRoll(s, id, now);
    case "move":
      return onMove(s, id, a.to, now);
    case "storm":
      return onStorm(s, id, a.space, now);
    case "buy":
      return onBuy(s, id, now);
    case "pass":
      return onPass(s, id, now);
    case "bid":
      return onBid(s, id, a.lot, a.amount, now);
    case "build":
      return onBuild(s, id, a.space, now);
    case "done":
      return onDone(s, id, now);
    case "offer":
      return onOffer(s, id, a, now);
    case "accept":
      return onAccept(s, id, a.id, now);
    case "decline":
      return onDecline(s, id, a.id);
    case "cancel":
      return onCancel(s, id);
  }
}

export const lofty: GameModule<LoftyState, LoftyAction, LoftySettings> = {
  id: GAME_ID,
  meta: { name: "Lofty", tagline: "Buy the sky. Mind the storm.", minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, accent: "#3fb8c4" },
  defaultSettings,
  parseSettings,
  parseAction,
  setup: newGame,
  onAction(state, playerId, action, now) {
    // The room doesn't run due timers before an action, so catch up here (spec §3 Dropping out): a
    // bid that arrives after the auction's deadline can't count.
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
  results: (s) => podiumOf(s).map(({ playerId, score }) => ({ playerId, name: nameOf(s, playerId), score })),
};

export type {
  AuctionResult, Bid, Deal, DealNews, DealOutcome, EventNews, LogEntry, LogKind, LoftyAction, LoftyPlayer, LoftySettings,
  LoftyState, LoftyView, MoveOption, Pace, Phase, PodiumEntry, Rounds, StormWhy, ViewPlayer, ViewSpace, YouView,
} from "./types";
export { defaultSettings, parseSettings } from "./settings";
export * from "./board";
export * from "./constants";
