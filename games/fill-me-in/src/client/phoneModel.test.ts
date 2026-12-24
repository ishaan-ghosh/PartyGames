import { describe, expect, it } from "vitest";
import type { RoundResult, ViewAnswer, ViewPlayer } from "../rules/types";
import { gainLabel, gainOf, latestAnswer, playedProgress, secondsLeft, winningAnswer } from "./phoneModel";

const player = (id: string, o: Partial<ViewPlayer> = {}): ViewPlayer => ({
  id,
  name: id,
  avatar: { emoji: "🙂", color: "#336699" },
  score: 0,
  connected: true,
  played: false,
  judge: false,
  ...o,
});

describe("playedProgress", () => {
  it("counts connected non-judge players, and players who played", () => {
    const players = [
      player("judge", { judge: true }),
      player("a", { played: true }),
      player("b"),
      player("c", { connected: false }),
      player("d", { connected: false, played: true }),
    ];
    // judge excluded; c is offline and has not played, so they are not waited for.
    expect(playedProgress(players)).toEqual({ played: 2, total: 3 });
  });

  it("is 0 of 0 with nobody to wait for", () => {
    expect(playedProgress([player("judge", { judge: true })])).toEqual({ played: 0, total: 0 });
  });
});

describe("secondsLeft", () => {
  it("rounds up and never goes below zero", () => {
    expect(secondsLeft(10_000, 4_100)).toBe(6);
    expect(secondsLeft(10_000, 10_000)).toBe(0);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
  });
});

describe("gains", () => {
  const result: RoundResult = { winnerId: "0", crowd: false, authors: {}, bets: {}, gained: { a: 4 } };

  it("reads a player's points, 0 when they gained none or there is no result", () => {
    expect(gainOf(result, "a")).toBe(4);
    expect(gainOf(result, "b")).toBe(0);
    expect(gainOf(null, "a")).toBe(0);
  });

  it("labels points with a plus sign", () => {
    expect(gainLabel(4)).toBe("+4");
    expect(gainLabel(0)).toBe("+0");
  });
});

describe("answers", () => {
  const revealed: ViewAnswer[] = [
    { id: "0", parts: ["x"] },
    { id: "1", parts: ["y"] },
  ];

  it("latestAnswer is the newest revealed, or null", () => {
    expect(latestAnswer(revealed)?.id).toBe("1");
    expect(latestAnswer([])).toBeNull();
  });

  it("winningAnswer pairs the winning answer with its author", () => {
    const result: RoundResult = { winnerId: "0", crowd: false, authors: { "0": "p1", "1": "p2" }, bets: {}, gained: {} };
    expect(winningAnswer({ result, revealed })).toEqual({ answer: revealed[0], authorId: "p1" });
  });

  it("winningAnswer is null with no result, no winner, or a winner that is not listed", () => {
    expect(winningAnswer({ result: null, revealed })).toBeNull();
    const none: RoundResult = { winnerId: null, crowd: true, authors: {}, bets: {}, gained: {} };
    expect(winningAnswer({ result: none, revealed })).toBeNull();
    const gone: RoundResult = { ...none, winnerId: "9" };
    expect(winningAnswer({ result: gone, revealed })).toBeNull();
  });
});
