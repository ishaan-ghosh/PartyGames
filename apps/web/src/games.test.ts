import { describe, expect, it } from "vitest";
import { clientGames, getClientGame } from "./games";

describe("getClientGame", () => {
  it("returns registered games", () => {
    expect(getClientGame("doodle-dash")).toBe(clientGames["doodle-dash"]);
    expect(getClientGame("fill-me-in")).toBe(clientGames["fill-me-in"]);
    expect(getClientGame("lofty")).toBe(clientGames["lofty"]);
    expect(getClientGame("puff-up")).toBe(clientGames["puff-up"]);
  });

  it("lists Doodle Dash, Fill Me In, Lofty, then Puff Up", () => {
    expect(Object.keys(clientGames)).toEqual(["doodle-dash", "fill-me-in", "lofty", "puff-up"]);
  });

  it("has Fill Me In's look and lobby summary", () => {
    const fill = getClientGame("fill-me-in")!;
    expect(fill.emoji).toBe("✍️");
    expect(fill.meta).toEqual({ name: "Fill Me In", tagline: "Fill the blank. Read the room.", minPlayers: 3, maxPlayers: 12, accent: "#e53170" });
    expect(fill.LobbySummary).toBeDefined();
    expect(getClientGame("doodle-dash")!.LobbySummary).toBeUndefined();
  });

  it("has Lofty's look", () => {
    const lofty = getClientGame("lofty")!;
    expect(lofty.emoji).toBe("🏝️");
    expect(lofty.meta).toEqual({ name: "Lofty", tagline: "Buy the sky. Mind the storm.", minPlayers: 2, maxPlayers: 12, accent: "#3fb8c4" });
  });

  it("has Puff Up's look", () => {
    const puff = getClientGame("puff-up")!;
    expect(puff.emoji).toBe("🐡");
    expect(puff.meta).toEqual({ name: "Puff Up", tagline: "Say something. Pass it on.", minPlayers: 2, maxPlayers: 12, accent: "#f5b83d" });
  });

  it("returns undefined for unknown ids, including Object.prototype keys", () => {
    for (const id of ["nope", "constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(getClientGame(id)).toBeUndefined();
    }
  });
});
