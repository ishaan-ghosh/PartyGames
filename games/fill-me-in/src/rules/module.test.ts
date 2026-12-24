import type { ContentDeck, GameContent } from "@party/shared";
import { describe, expect, it } from "vitest";
import { answersNeeded } from "./cards";
import { fillMeIn } from "./index";
import { posOf, players } from "./testkit";
import type { FillState } from "./types";

const deck = (prompts: number, answers: number): ContentDeck => ({
  id: "d1",
  name: "Placeholder Deck",
  spice: "mild",
  prompts: Array.from({ length: prompts }, (_, i) => `Prompt ${i + 1} ___.`),
  answers: Array.from({ length: answers }, (_, i) => `Answer ${i + 1}.`),
});
const content = (p = 10, a = 100): GameContent => ({ decks: [deck(p, a)] });
const newState = (n = 4, seed = 7) => fillMeIn.setup(players(n), fillMeIn.defaultSettings, seed, 0, content());

function everyonePlays(s: FillState, now: number): FillState {
  for (const id of ["p2", "p3", "p4"]) {
    const card = String(s.hands[id]![0]);
    s = fillMeIn.onAction(s, id, { t: "play", answers: [{ card }] }, now).state;
  }
  return s;
}

describe("the Fill Me In module", () => {
  it("has its name, tagline, player range and accent", () => {
    expect(fillMeIn.id).toBe("fill-me-in");
    expect(fillMeIn.meta).toEqual({ name: "Fill Me In", tagline: "Fill the blank. Read the room.", minPlayers: 3, maxPlayers: 12, accent: "#e53170" });
  });

  it("asks the room for the chosen decks and checks them with checkContent", () => {
    expect(fillMeIn.content!.request({ ...fillMeIn.defaultSettings, decks: ["a", "b"] })).toEqual({ decks: ["a", "b"] });
    expect(fillMeIn.content!.request(fillMeIn.defaultSettings)).toEqual({ decks: "all" });
    expect(fillMeIn.content!.check(fillMeIn.defaultSettings, content(3, 100), players(4))).toMatch(/3 prompts; this game needs 4/);
    expect(fillMeIn.content!.check(fillMeIn.defaultSettings, content(), players(4))).toBeNull();
  });

  it("sets up with the kept cards: `rounds` prompts and the formula count of answers, deterministically", () => {
    const s = newState();
    expect(s.cards.prompts).toHaveLength(4);
    expect(s.cards.answers).toHaveLength(answersNeeded(4, s.cards.prompts));
    expect(s.phase).toBe("play");
    expect(newState()).toEqual(newState());
    expect(newState(4, 8).cards.prompts).not.toEqual(newState(4, 7).cards.prompts);
  });

  it("catches up due timers before an action: a pick 1 ms after the deadline becomes a crowd pick", () => {
    let s = everyonePlays(newState(), 1_000);
    s = fillMeIn.onAction(s, "p1", { t: "reveal" }, 2_000).state;
    s = fillMeIn.onAction(s, "p1", { t: "reveal" }, 3_000).state;
    expect(s.phase).toBe("pick");
    const bettor = ["p2", "p3", "p4"].find((id) => posOf(s, id) !== 1)!;
    s = fillMeIn.onAction(s, bettor, { t: "bet", answerId: "1" }, 4_000).state;
    const deadline = fillMeIn.nextTimerAt(s)!;
    const r = fillMeIn.onAction(s, "p1", { t: "pick", answerId: "0" }, deadline + 1);
    expect(r.rejected).toBe("wrong_phase");
    expect(r.quiet).toBe(false); // time moved the game on: the room must rebroadcast
    expect(r.state).toMatchObject({ phase: "score", crowd: true, winner: 1 });
  });

  it("a Next racing the 8 s auto-reveal shows one answer, not two", () => {
    const s = everyonePlays(newState(), 1_000); // reveal: answer 0 shown at 1 s
    expect(s.revealed).toBe(1);
    const r = fillMeIn.onAction(s, "p1", { t: "reveal" }, 1_000 + 8_000 + 1);
    expect(r.rejected).toBe("too_soon");
    expect(r.state.revealed).toBe(2); // only the auto-reveal's answer
    expect(r.quiet).toBe(false);
  });

  it("refuses a play that arrives after the play deadline, once the timers catch up", () => {
    const s = newState();
    const card = String(s.hands.p2![0]);
    const r = fillMeIn.onAction(s, "p2", { t: "play", answers: [{ card }] }, 60_001);
    expect(r.rejected).toBe("wrong_phase");
    expect(r.state.phase).toBe("notice");
  });

  it("passes accepted actions through without a quiet flag, and refused ones as quiet", () => {
    const s = newState();
    const card = String(s.hands.p2![0]);
    expect(fillMeIn.onAction(s, "p2", { t: "play", answers: [{ card }] }, 1_000).quiet).toBeUndefined();
    expect(fillMeIn.onAction(s, "p2", { t: "play", answers: [{ card }] }, 1_000)).toMatchObject({ quiet: true, rejected: "already_played" });
  });

  it("is over only at the end, and reports results by score", () => {
    const s = newState();
    expect(fillMeIn.isOver(s)).toBe(false);
    Object.assign(s.scores, { p1: 2, p2: 6, p3: 0, p4: 6 });
    s.phase = "over";
    expect(fillMeIn.isOver(s)).toBe(true);
    expect(fillMeIn.results(s).map((r) => [r.name, r.score])).toEqual([["P2", 6], ["P4", 6], ["P1", 2], ["P3", 0]]);
  });

  it("survives a save and restore through its card parts, with the same views", () => {
    const s = everyonePlays(newState(), 1_000);
    const { state, parts } = fillMeIn.splitSave!(s);
    const record = structuredClone(state);
    const values = structuredClone(Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.value])));
    const back = fillMeIn.joinSave!(record, values);
    for (const viewer of [{ kind: "screen" } as const, { kind: "player", playerId: "p2" } as const]) {
      expect(fillMeIn.view(back, viewer)).toEqual(fillMeIn.view(s, viewer));
    }
  });

  it("parses actions and settings through its own parsers", () => {
    expect(fillMeIn.parseAction({ t: "reveal" })).toEqual({ t: "reveal" });
    expect(fillMeIn.parseAction({ t: "draw" })).toBeNull();
    expect(fillMeIn.parseSettings({ judgeTurns: 2 }, fillMeIn.defaultSettings).judgeTurns).toBe(2);
  });
});
