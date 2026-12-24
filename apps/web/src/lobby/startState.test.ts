import { describe, expect, it } from "vitest";
import { STARTING_MS, startButton } from "./startState";

const ready = { gameName: "Placeholder Game", missing: 0, online: true, starting: false };

describe("startButton", () => {
  it("shows Start <game> when the host can go", () => {
    expect(startButton(ready)).toEqual({ label: "Start Placeholder Game", disabled: false });
  });

  it("asks for a game first", () => {
    expect(startButton({ ...ready, gameName: null })).toEqual({ label: "Pick a game", disabled: true });
  });

  it("counts the players still missing, singular and plural", () => {
    expect(startButton({ ...ready, missing: 1 })).toEqual({ label: "Need 1 more player", disabled: true });
    expect(startButton({ ...ready, missing: 2 })).toEqual({ label: "Need 2 more players", disabled: true });
  });

  it("says Reconnecting… while the connection isn't welcomed", () => {
    expect(startButton({ ...ready, online: false })).toEqual({ label: "Reconnecting…", disabled: true });
  });

  it("shows a disabled Starting… after Start was pressed", () => {
    expect(startButton({ ...ready, starting: true })).toEqual({ label: "Starting…", disabled: true });
  });

  it("gives Starting… for at most 8 s", () => {
    expect(STARTING_MS).toBe(8_000);
  });
});
