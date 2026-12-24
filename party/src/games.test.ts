import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_ID, games } from "./games";

describe("the server's game registry", () => {
  it("has Doodle Dash (still the default), Fill Me In, which loads content at Start, and Lofty", () => {
    expect(Object.keys(games)).toEqual(["doodle-dash", "fill-me-in", "lofty"]);
    expect(DEFAULT_GAME_ID).toBe("doodle-dash");
    expect(games["fill-me-in"]!.content).toBeDefined();
    expect(games["doodle-dash"]!.content).toBeUndefined();
    expect(games["lofty"]!.content).toBeUndefined();
  });
});
