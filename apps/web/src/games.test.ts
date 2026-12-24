import { describe, expect, it } from "vitest";
import { clientGames, getClientGame } from "./games";

describe("getClientGame", () => {
  it("returns registered games", () => {
    expect(getClientGame("doodle-dash")).toBe(clientGames["doodle-dash"]);
    expect(getClientGame("fill-me-in")).toBe(clientGames["fill-me-in"]);
    expect(getClientGame("lofty")).toBe(clientGames["lofty"]);
  });

  it("lists Doodle Dash, then Fill Me In with its look and lobby summary, then Lofty", () => {
    expect(Object.keys(clientGames)).toEqual(["doodle-dash", "fill-me-in", "lofty"]);
    const fill = getClientGame("fill-me-in")!;
    expect(fill.emoji).toBe("✍️");
    expect(fill.meta).toEqual({ name: "Fill Me In", tagline: "Fill the blank. Read the room.", minPlayers: 3, maxPlayers: 12, accent: "#e53170" });
    expect(fill.LobbySummary).toBeDefined();
    expect(getClientGame("doodle-dash")!.LobbySummary).toBeUndefined();
    const lofty = getClientGame("lofty")!;
    expect(lofty.emoji).toBe("🏝️");
    expect(lofty.meta).toEqual({ name: "Lofty", tagline: "Buy the sky. Mind the storm.", minPlayers: 2, maxPlayers: 12, accent: "#3fb8c4" });
  });

  it("returns undefined for unknown ids, including Object.prototype keys", () => {
    for (const id of ["nope", "constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(getClientGame(id)).toBeUndefined();
    }
  });
});
