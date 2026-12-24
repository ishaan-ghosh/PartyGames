import { describe, expect, it } from "vitest";
import { DEFAULT_GAME_ID, games } from "./games";

describe("the server's game registry", () => {
  it("has Doodle Dash (still the default) and Fill Me In, which loads content at Start", () => {
    expect(Object.keys(games)).toEqual(["doodle-dash", "fill-me-in"]);
    expect(DEFAULT_GAME_ID).toBe("doodle-dash");
    expect(games["fill-me-in"]!.content).toBeDefined();
    expect(games["doodle-dash"]!.content).toBeUndefined();
  });
});
