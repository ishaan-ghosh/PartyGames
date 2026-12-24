import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings } from "./settings";

describe("settings", () => {
  it("default to 10 rounds at the relaxed pace", () => {
    expect(defaultSettings).toEqual({ rounds: 10, pace: "relaxed" });
    expect(parseSettings(undefined)).toEqual(defaultSettings);
  });

  it("take the listed choices only", () => {
    for (const rounds of [6, 10, 14]) expect(parseSettings({ rounds }).rounds).toBe(rounds);
    expect(parseSettings({ rounds: 7, pace: "warp" })).toEqual(defaultSettings);
    expect(parseSettings({ rounds: "6", pace: "quick" })).toEqual({ rounds: 10, pace: "quick" });
  });

  it("keep the previous value of a missing or invalid field", () => {
    expect(parseSettings({ rounds: 14 }, { rounds: 6, pace: "quick" })).toEqual({ rounds: 14, pace: "quick" });
    expect(parseSettings({ pace: 3 }, { rounds: 6, pace: "quick" })).toEqual({ rounds: 6, pace: "quick" });
    expect(parseSettings(null, { rounds: 99, pace: "quick" } as never)).toEqual({ rounds: 10, pace: "quick" });
  });
});
