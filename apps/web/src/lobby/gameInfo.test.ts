import { describe, expect, it } from "vitest";
import { clientGames } from "../games";
import { playersLabel, playersMissing } from "./gameInfo";

describe("game card info", () => {
  it("labels the player range", () => {
    expect(playersLabel({ minPlayers: 2, maxPlayers: 12 })).toBe("2–12 players");
    expect(playersLabel({ minPlayers: 4, maxPlayers: 4 })).toBe("4 players");
  });

  it("counts missing players, never below zero", () => {
    expect([0, 2, 3, 9].map((n) => playersMissing({ minPlayers: 3 }, n))).toEqual([3, 1, 0, 0]);
  });

  it("every game explains itself in two to four short steps", () => {
    for (const g of Object.values(clientGames)) {
      expect(g.howTo?.length, g.id).toBeGreaterThanOrEqual(2);
      expect(g.howTo!.length, g.id).toBeLessThanOrEqual(4);
      for (const step of g.howTo!) expect(step.length, step).toBeLessThanOrEqual(90);
    }
  });
});
