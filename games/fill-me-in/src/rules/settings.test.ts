import { describe, expect, it } from "vitest";
import { MAX_DECK_IDS } from "./constants";
import { defaultSettings, parseSettings } from "./settings";
import type { FillSettings } from "./types";

describe("parseSettings", () => {
  it("defaults to every deck, 1 judge turn, 60 s and 2 write-ins", () => {
    expect(defaultSettings).toEqual({ decks: "all", judgeTurns: 1, playTime: 60, writeIns: 2 });
    expect(parseSettings(undefined)).toEqual(defaultSettings);
    expect(parseSettings("junk")).toEqual(defaultSettings);
  });

  it("accepts every allowed value", () => {
    for (const judgeTurns of [1, 2, 3]) expect(parseSettings({ judgeTurns }).judgeTurns).toBe(judgeTurns);
    for (const playTime of [45, 60, 90]) expect(parseSettings({ playTime }).playTime).toBe(playTime);
    for (const writeIns of [0, 1, 2, 3]) expect(parseSettings({ writeIns }).writeIns).toBe(writeIns);
    expect(parseSettings({ decks: ["d1", "d2"] }).decks).toEqual(["d1", "d2"]);
    expect(parseSettings({ decks: [] }).decks).toEqual([]);
    expect(parseSettings({ decks: "all" }, { ...defaultSettings, decks: ["d1"] }).decks).toBe("all");
  });

  it("keeps the previous value for a missing or invalid field, so a form can send only what changed", () => {
    const prev: FillSettings = { decks: ["d1"], judgeTurns: 2, playTime: 45, writeIns: 3 };
    expect(parseSettings({ judgeTurns: 4, playTime: "60", writeIns: -1, decks: "some" }, prev)).toEqual(prev);
    expect(parseSettings({ playTime: 90 }, prev)).toEqual({ ...prev, playTime: 90 });
  });

  it("falls back to the defaults when the previous settings are themselves invalid", () => {
    const broken = { decks: 5, judgeTurns: 9, playTime: 1, writeIns: 8 } as unknown as FillSettings;
    expect(parseSettings({}, broken)).toEqual(defaultSettings);
  });

  it("checks deck id shapes only: 1–64 characters, strings, no duplicates, at most 100", () => {
    const ids = Array.from({ length: 120 }, (_, i) => `deck-${i}`);
    const s = parseSettings({ decks: ["", "x".repeat(65), "x".repeat(64), "ok", "ok", 7, null, ...ids] });
    expect(s.decks).toEqual(["x".repeat(64), "ok", ...ids.slice(0, MAX_DECK_IDS - 2)]);
    expect((s.decks as string[]).length).toBe(MAX_DECK_IDS);
  });

  it("never shares the previous list", () => {
    const prev: FillSettings = { ...defaultSettings, decks: ["d1"] };
    const next = parseSettings({}, prev);
    (next.decks as string[]).push("d2");
    expect(prev.decks).toEqual(["d1"]);
  });
});
