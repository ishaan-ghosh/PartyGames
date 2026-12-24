import { describe, expect, it } from "vitest";
import { defaultSettings, puffUp } from "./index";
import { BASE_SETTINGS, players, puffing, say, start, T0, T1 } from "./testkit";

describe("the module", () => {
  it("has its look and limits", () => {
    expect(puffUp.id).toBe("puff-up");
    expect(puffUp.meta).toEqual({ name: "Puff Up", tagline: "Say something. Pass it on.", minPlayers: 2, maxPlayers: 12, accent: "#f5b83d" });
    expect(puffUp.defaultSettings).toBe(defaultSettings);
    expect(puffUp.content).toBeUndefined();
  });

  it("sets up a game that survives being saved", () => {
    const s = puffUp.setup(players(3), BASE_SETTINGS, 42, T0);
    expect(s).toMatchObject({ phase: "ready", popped: 0 });
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it("starts a game with someone already offline", () => {
    const roster = players(3).map((p) => ({ ...p, connected: p.id !== "p2" }));
    for (let seed = 0; seed < 10; seed++) expect(puffUp.setup(roster, BASE_SETTINGS, seed, T0).holderId).not.toBe("p2");
  });

  it("catches up on due timers before an action: an answer sent after the pop doesn't count", () => {
    const s = puffing({ left: 10_000 });
    const r = puffUp.onAction(s, "p1", { t: "answer", text: "cat" }, T1 + 10_000);
    expect(r.rejected).toBe("wrong_phase");
    expect(r.quiet).toBe(false); // the room must send the pop
    expect(r.state).toMatchObject({ phase: "pop", spikedId: "p1", answers: [] });
  });

  it("refuses quietly when nothing changed", () => {
    const s = puffing();
    expect(puffUp.onAction(s, "p2", { t: "answer", text: "cat" }, T1 + 1)).toMatchObject({ quiet: true, rejected: "not_your_turn" });
  });

  it("closes a vote before counting one that comes too late", () => {
    const s = say(puffing({ n: 2 }), "cat", T1);
    const r = puffUp.onAction(s, "p2", { t: "vote", answerId: s.answers[0]!.id, vote: "nope" }, T1 + 5_000);
    expect(r).toMatchObject({ rejected: "closed", quiet: false });
    expect(r.state.answers[0]!.struck).toBe(false);
  });

  it("gives results, best first", () => {
    const s = start({ n: 3 });
    s.scores = { p1: 1, p2: 5, p3: 3 };
    expect(puffUp.results(s).map((r) => [r.name, r.score])).toEqual([["P2", 5], ["P3", 3], ["P1", 1]]);
    expect(puffUp.isOver(s)).toBe(false);
    s.phase = "over";
    expect(puffUp.isOver(s)).toBe(true);
  });
});
