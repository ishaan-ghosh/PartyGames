import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_ID, games } from "./games";

describe("the server's game registry", () => {
  it("has Doodle Dash (still the default), Fill Me In, which loads content at Start, Lofty and Puff Up", () => {
    expect(Object.keys(games)).toEqual(["doodle-dash", "fill-me-in", "lofty", "puff-up"]);
    expect(DEFAULT_GAME_ID).toBe("doodle-dash");
    expect(games["fill-me-in"]!.content).toBeDefined();
    for (const id of ["doodle-dash", "lofty", "puff-up"]) expect(games[id]!.content, id).toBeUndefined();
  });
});
