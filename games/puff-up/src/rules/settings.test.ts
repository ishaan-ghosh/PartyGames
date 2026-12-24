import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings, publicSettings } from "./settings";
import type { PuffSettings } from "./types";

const withCustom: PuffSettings = { ...defaultSettings, customCategories: ["Name a cousin", "Name a bad haircut we've had"] };

describe("parseSettings", () => {
  it("defaults to 8 pops, normal speed and every pack", () => {
    expect(parseSettings(undefined)).toEqual({ pops: 8, speed: "normal", packs: ["everyday", "silly", "brainy"], customCategories: [] });
    expect(parseSettings("junk")).toEqual(defaultSettings);
  });

  it("takes only the listed pops and speeds, and keeps the previous value otherwise", () => {
    const prev = parseSettings({ pops: 12, speed: "chill" });
    expect(prev).toMatchObject({ pops: 12, speed: "chill" });
    expect(parseSettings({ pops: 7, speed: "warp" }, prev)).toMatchObject({ pops: 12, speed: "chill" });
    expect(parseSettings({ pops: 5 }, prev)).toMatchObject({ pops: 5, speed: "chill" });
  });

  it("cleans the pack list, in a fixed order", () => {
    expect(parseSettings({ packs: ["brainy", "nope", "everyday", "brainy"] }).packs).toEqual(["everyday", "brainy"]);
  });

  it("needs a pack unless there are custom categories", () => {
    const prev = parseSettings({ packs: ["silly"] });
    expect(parseSettings({ packs: [] }, prev).packs).toEqual(["silly"]);
    expect(parseSettings({ packs: [], customCategories: ["Name a cousin"] }, prev).packs).toEqual([]);
    // Clearing the last custom categories brings the packs back.
    expect(parseSettings({ customCategories: [] }, { ...withCustom, packs: [] }).packs).toEqual(defaultSettings.packs);
  });

  it("cleans custom categories: 1–60 characters, no repeats, at most 40", () => {
    const long = "x".repeat(61);
    const input = ["  Name   a cousin ", "name a COUSIN", "", 5, "🐡", long, "x".repeat(60)];
    expect(parseSettings({ customCategories: input }).customCategories).toEqual(["Name a cousin", "x".repeat(60)]);
    const many = Array.from({ length: 50 }, (_, i) => `Name thing ${i}`);
    expect(parseSettings({ customCategories: many }).customCategories).toEqual(many.slice(0, 40));
  });

  it("keeps the custom categories when an update leaves them out, and can add to them", () => {
    expect(parseSettings({ pops: 5 }, withCustom).customCategories).toEqual(withCustom.customCategories);
    expect(parseSettings({ addCustomCategories: ["Name a pet"] }, withCustom).customCategories).toEqual([...withCustom.customCategories, "Name a pet"]);
    expect(parseSettings({ customCategories: [] }, withCustom).customCategories).toEqual([]);
  });
});

describe("publicSettings", () => {
  const counted = { pops: 8, speed: "normal", packs: ["everyday", "silly", "brainy"], customCategoryCount: 2 };

  it("shows the custom categories to a host phone in the lobby", () => {
    expect(publicSettings(withCustom, { isHost: true, kind: "player", phase: "lobby" })).toEqual(withCustom);
  });

  it("shows only their count to everyone else, and to the host too during play", () => {
    for (const phase of ["lobby", "playing"] as const) {
      expect(publicSettings(withCustom, { isHost: false, kind: "player", phase })).toEqual(counted);
      expect(publicSettings(withCustom, { isHost: false, kind: "screen", phase })).toEqual(counted);
      expect(publicSettings(withCustom, { isHost: true, kind: "screen", phase })).toEqual(counted);
    }
    expect(publicSettings(withCustom, { isHost: true, kind: "player", phase: "playing" })).toEqual(counted);
  });

  it("round-trips: a form that only saw the count keeps the categories", () => {
    const seen = publicSettings(withCustom, { isHost: true, kind: "screen", phase: "lobby" });
    expect(parseSettings({ ...seen, pops: 5 }, withCustom)).toEqual({ ...withCustom, pops: 5 });
  });
});
