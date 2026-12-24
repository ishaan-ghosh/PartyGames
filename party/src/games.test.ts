import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_ID, games } from "./games";

describe("what clients see of the random seed", () => {
  it.each(["doodle-dash", "fill-me-in", "lofty", "puff-up"])("is nothing, in %s", (id) => {
    const game = games[id]!;
    const players = ["p1", "p2", "p3"].map((p) => ({ id: p, name: p, avatar: { emoji: "🦊", color: "#ff0000" }, connected: true }));
    const numbered = (what: string, n: number) => Array.from({ length: n }, (_, i) => `${what} ${i + 1}.`);
    const content = { decks: [{ id: "d1", name: "Placeholder Deck", spice: "mild" as const, prompts: numbered("___ Prompt", 40), answers: numbered("Answer", 100) }] };
    let now = 1_000;
    let state = game.setup(players, game.defaultSettings, "00112233445566778899aabbccddeeff", now, game.content && content);
    for (let step = 0; step < 30; step++) {
      expect((state as { seed: unknown }).seed).toMatch(/^[0-9a-f]{32}$/);
      for (const viewer of [{ kind: "screen" }, { kind: "player", playerId: "p1" }, { kind: "player", playerId: "late" }] as const) {
        expect(JSON.stringify(game.view(state, viewer))).not.toMatch(/[0-9a-f]{32}/);
      }
      now = game.nextTimerAt(state) ?? now;
      state = game.onTimer(state, now);
    }
  });
});

describe("the server's game registry", () => {
  it("has Doodle Dash (still the default), Fill Me In, which loads content at Start, Lofty and Puff Up", () => {
    expect(Object.keys(games)).toEqual(["doodle-dash", "fill-me-in", "lofty", "puff-up"]);
    expect(DEFAULT_GAME_ID).toBe("doodle-dash");
    expect(games["fill-me-in"]!.content).toBeDefined();
    for (const id of ["doodle-dash", "lofty", "puff-up"]) expect(games[id]!.content, id).toBeUndefined();
  });
});
