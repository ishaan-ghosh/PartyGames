import { describe, expect, it } from "vitest";
import { clientGames, getClientGame } from "./games";

describe("getClientGame", () => {
  it("returns registered games", () => {
    expect(getClientGame("doodle-dash")).toBe(clientGames["doodle-dash"]);
    expect(getClientGame("fill-me-in")).toBe(clientGames["fill-me-in"]);
  });

  it("lists Doodle Dash, then Fill Me In with its look and lobby summary", () => {
    expect(Object.keys(clientGames)).toEqual(["doodle-dash", "fill-me-in"]);
    const fill = getClientGame("fill-me-in")!;
    expect(fill.emoji).toBe("✍️");
    expect(fill.meta).toEqual({ name: "Fill Me In", tagline: "Fill the blank. Read the room.", minPlayers: 3, maxPlayers: 12, accent: "#e53170" });
    expect(fill.LobbySummary).toBeDefined();
    expect(getClientGame("doodle-dash")!.LobbySummary).toBeUndefined();
  });

  it("returns undefined for unknown ids, including Object.prototype keys", () => {
    for (const id of ["nope", "constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(getClientGame(id)).toBeUndefined();
    }
  });
});
