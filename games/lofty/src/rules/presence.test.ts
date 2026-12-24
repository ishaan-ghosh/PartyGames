import { describe, expect, it } from "vitest";
import { DROP_GRACE_MS, OFFLINE_MS, ROLL_MS } from "./constants";
import { onPresence } from "./presence";
import { own, put, rigDice, start } from "./testkit";
import { land, nextTimerAt, onBid, onTimer, startAuction } from "./turn";

describe("pausing", () => {
  it("waits for 2 connected players before a turn starts, then starts that turn afresh", () => {
    const s = start({ n: 3 });
    onPresence(s, "p2", false, 1_000);
    onPresence(s, "p3", false, 1_000);
    expect(s.phase).toBe("roll"); // the turn in progress goes on
    land(put(s, "p1", 8), 2_000);
    expect(s).toMatchObject({ phase: "paused", turn: 1, phaseEndsAt: null });
    expect(nextTimerAt(s)).toBeNull();
    onPresence(s, "p3", true, 50_000);
    expect(s).toMatchObject({ phase: "roll", turn: 1, phaseStartedAt: 50_000 });
    expect(nextTimerAt(s)).toBe(50_000 + OFFLINE_MS); // p2 is still away
  });

  it("doesn't drift the storm or count the round again on resuming", () => {
    const s = start({ n: 2 });
    s.turn = 1;
    onPresence(s, "p1", false, 1_000);
    land(put(s, "p2", 8), 2_000);
    const { storm, round } = s;
    expect(s).toMatchObject({ phase: "paused", turn: 0, round: 1 });
    onPresence(s, "p1", true, 9_000);
    expect(s).toMatchObject({ phase: "roll", turn: 0, storm, round });
  });

  it("with everyone gone, the turn plays itself out on 4 s timers and then the game waits", () => {
    const s = start({ n: 2 });
    onPresence(s, "p1", false, 0);
    onPresence(s, "p2", false, 0);
    let steps = 0;
    for (let at = nextTimerAt(s); at !== null; at = nextTimerAt(s)) {
      onTimer(s, at);
      if (++steps > 20) throw new Error("never paused");
    }
    expect(s).toMatchObject({ phase: "paused", turn: 1 });
  });
});

describe("kicked players", () => {
  it("lose their islands, and their turns are skipped", () => {
    const s = own(start({ n: 3 }), "p2", [5, 6], 2);
    onPresence(s, "p2", false, 1_000, "kicked");
    expect([s.owners[5], s.lanterns[5], s.owners[6]]).toEqual([null, 0, null]);
    land(put(s, "p1", 8), 2_000);
    expect(s.turn).toBe(2);
    land(put(s, "p3", 8), 3_000);
    expect(s).toMatchObject({ round: 1, turn: 0 });
  });

  it("on their own turn, the turn ends at once", () => {
    const s = start({ n: 3 });
    onPresence(s, "p1", false, 1_000, "kicked");
    expect(s).toMatchObject({ phase: "roll", turn: 1, phaseStartedAt: 1_000 });
    const t = land(put(start({ n: 3 }), "p1", 5), 0);
    onPresence(t, "p1", false, 1_000, "kicked");
    expect(t).toMatchObject({ phase: "roll", turn: 1, lot: null });
  });

  it("during their own auction, the others finish it, and then the turn passes", () => {
    const s = startAuction(start({ n: 3 }), 5, 0);
    onBid(s, "p1", 5, 100, 100);
    onPresence(s, "p1", false, 200, "kicked");
    expect(s.phase).toBe("auction");
    onBid(s, "p2", 5, 30, 300);
    onBid(s, "p3", 5, 20, 300);
    expect(s).toMatchObject({ phase: "bids", auction: { winnerId: "p2" } });
    onTimer(s, s.phaseEndsAt!);
    expect(s).toMatchObject({ phase: "roll", turn: 1 });
  });

  it("can't come back, and end an event's calm they started", () => {
    const s = start({ n: 3 });
    s.calm = "p2";
    onPresence(s, "p2", false, 1_000, "kicked");
    expect(s.calm).toBeNull();
    onPresence(s, "p2", true, 2_000);
    expect(s.connected.p2).toBe(false);
  });

  it("end the game with a podium when fewer than 2 seats are left", () => {
    const s = start({ n: 2 });
    onPresence(s, "p2", false, 1_000, "kicked");
    expect(s.phase).toBe("podium");
    const paused = start({ n: 2 });
    onPresence(paused, "p2", false, 1_000);
    land(put(paused, "p1", 8), 2_000);
    expect(paused.phase).toBe("paused");
    onPresence(paused, "p2", false, 3_000, "kicked");
    expect(paused.phase).toBe("podium");
  });

  it("while paused on their turn, the turn moves on", () => {
    const s = start({ n: 4 });
    for (const id of ["p2", "p3", "p4"]) onPresence(s, id, false, 1_000);
    land(put(s, "p1", 8), 2_000);
    expect(s).toMatchObject({ phase: "paused", turn: 1 });
    onPresence(s, "p2", false, 3_000, "kicked");
    expect(s).toMatchObject({ phase: "paused", turn: 2 });
    onPresence(s, "p4", true, 4_000);
    expect(s).toMatchObject({ phase: "roll", turn: 2 });
  });
});

describe("presence changes", () => {
  it("ignore spectators", () => {
    const s = start();
    const before = structuredClone(s);
    onPresence(s, "late", true, 1_000);
    onPresence(s, "late", false, 2_000, "kicked");
    expect(s).toEqual(before);
  });

  it("run due timers first: a player back after their time ran out is too late", () => {
    const s = rigDice(start(), 2, 5);
    onPresence(s, "p1", false, 1_000);
    onPresence(s, "p1", true, 1_000 + DROP_GRACE_MS + 10);
    expect(s).toMatchObject({ phase: "move", dice: [2, 5] });
    const t = rigDice(start(), 2, 5);
    onPresence(t, "p3", false, ROLL_MS + 5);
    expect(t.phase).toBe("move");
  });
});
