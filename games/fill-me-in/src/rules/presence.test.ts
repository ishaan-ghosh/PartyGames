import { describe, expect, it } from "vitest";
import { JUDGE_GONE_MS, NOTICE_MS, PICK_MS, PODIUM_MS, REVEAL_STEP_MS } from "./constants";
import { onPresence } from "./presence";
import { judgeOf, nextTimerAt, onBet, onPick, onTimer, pickDeadline } from "./round";
import { others, playCards, posOf, start, toPick } from "./testkit";

describe("presence bookkeeping", () => {
  it("ignores ids that aren't seated (late joiners watch as spectators)", () => {
    const s = start({ n: 4 });
    const before = structuredClone(s);
    onPresence(s, "late", true, 1_000);
    onPresence(s, "late", false, 2_000, "kicked");
    expect(s).toEqual(before);
  });

  it("records when a player went offline, keeps the first time on repeats, and clears it on return", () => {
    const s = start({ n: 4 });
    onPresence(s, "p2", false, 1_000);
    onPresence(s, "p2", false, 5_000);
    expect(s.offlineSince.p2).toBe(1_000);
    onPresence(s, "p2", true, 6_000);
    expect(s).toMatchObject({ connected: { p2: true }, offlineSince: { p2: null } });
  });

  it("a kicked player is offline for good, keeps an earlier drop time, and stays on the scoreboard", () => {
    const s = start({ n: 4 });
    s.scores.p3 = 4;
    onPresence(s, "p3", false, 1_000);
    onPresence(s, "p3", false, 3_000, "kicked");
    expect(s.kicked).toEqual(["p3"]);
    expect(s.offlineSince.p3).toBe(1_000);
    onPresence(s, "p3", true, 4_000);
    expect(s.connected.p3).toBe(false);
    expect(s.players.map((p) => p.id)).toContain("p3");
    expect(s.scores.p3).toBe(4);
  });
});

describe("kicked players (through the kick reason)", () => {
  it("their played answer and their bet stand", () => {
    const s = toPick(start({ n: 5 }));
    const target = posOf(s, "p2");
    onBet(s, "p3", String(target));
    onPresence(s, "p3", false, 4_000, "kicked");
    onPresence(s, "p2", false, 4_000, "kicked");
    onPick(s, "p1", String(target), 5_000);
    expect(s.scores.p2).toBe(3);
    expect(s.scores.p3).toBe(1);
  });

  it("their judge turns are skipped at once, without the 10 s wait", () => {
    const s = toPick(start({ n: 4 }));
    onPresence(s, "p2", false, 4_000, "kicked"); // p2 judges round 2
    onPick(s, "p1", "0", 5_000);
    onTimer(s, 5_000 + 6_000); // the score ends; round 2 would start now
    expect(s).toMatchObject({ phase: "notice", notice: "skipped", round: 1 });
  });
});

describe("the play phase and presence", () => {
  it("ends the play phase early when the last unplayed player drops", () => {
    const s = start({ n: 4 });
    playCards(s, ["p2", "p3"], 1_000);
    expect(s.phase).toBe("play");
    onPresence(s, "p4", false, 2_000);
    expect(s).toMatchObject({ phase: "reveal", lastRevealAt: 2_000 });
  });

  it("never ends early with no answers in, however many drop", () => {
    const s = start({ n: 4 });
    for (const id of ["p2", "p3", "p4"]) onPresence(s, id, false, 1_000);
    expect(s.phase).toBe("play");
  });

  it("a drop mid-round never freezes it: the reveal carries on with 2 connected", () => {
    const s = start({ n: 4 });
    playCards(s, others(s), 1_000);
    onPresence(s, "p3", false, 2_000);
    onPresence(s, "p4", false, 2_000);
    onTimer(s, 1_000 + REVEAL_STEP_MS);
    expect(s).toMatchObject({ phase: "reveal", revealed: 2 });
  });
});

describe("pausing", () => {
  it("pauses when fewer than 3 are connected as a round would start, and resumes with the next round at 3", () => {
    const s = start({ n: 4 });
    onPresence(s, "p3", false, 1_000);
    onPresence(s, "p4", false, 1_000);
    onTimer(s, 60_000); // no answers → notice
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s).toMatchObject({ phase: "paused", round: 1 });
    onPresence(s, "p3", true, 70_000);
    expect(s).toMatchObject({ phase: "play", round: 1, phaseEndsAt: 70_000 + 60_000 });
    expect(judgeOf(s)).toBe("p2");
  });

  it("keeps only the end-check timer while paused, and re-arms it on presence changes", () => {
    const s = start({ n: 4 });
    onPresence(s, "p3", false, 1_000);
    onPresence(s, "p4", false, 5_000);
    onTimer(s, 60_000);
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s.phase).toBe("paused");
    // Every remaining judge's 10 s mark has passed except none: p3 and p4 are long gone, p2 is online.
    expect(nextTimerAt(s)).toBeNull();
    onPresence(s, "p2", false, 70_000); // now only p1 is connected; p2's 10 s mark is the next end check
    expect(nextTimerAt(s)).toBe(70_000 + JUDGE_GONE_MS);
  });

  it("ends instead of pausing when every remaining round's judge is kicked or gone", () => {
    const s = start({ n: 4 });
    s.round = 2; // p3 and p4 judge rounds 3 and 4
    onPresence(s, "p3", false, 0, "kicked");
    onPresence(s, "p4", false, 0);
    onPresence(s, "p2", false, 0);
    onTimer(s, 60_000); // no answers → notice → round 3 would start: 1 connected, nothing playable
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s.phase).toBe("podium");
    expect(s.phaseEndsAt).toBe(60_000 + NOTICE_MS + PODIUM_MS);
  });

  it("ends the paused game when the last offline remaining judge passes 10 s offline", () => {
    const s = start({ n: 4 });
    s.round = 2;
    onPresence(s, "p3", false, 0, "kicked");
    onPresence(s, "p2", false, 0);
    onTimer(s, 60_000);
    onPresence(s, "p4", false, 62_000); // p4 judges round 4: offline 1 s when round 3 would start
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s.phase).toBe("paused");
    expect(nextTimerAt(s)).toBe(62_000 + JUDGE_GONE_MS);
    onTimer(s, 62_000 + JUDGE_GONE_MS);
    expect(s.phase).toBe("podium");
  });

  it("re-checks on every presence change while paused: a kick can end it", () => {
    const s = start({ n: 4 });
    onPresence(s, "p3", false, 1_000);
    onPresence(s, "p4", false, 55_000);
    onTimer(s, 60_000); // no answers → notice
    onTimer(s, 60_000 + NOTICE_MS); // 2 connected → paused
    expect(s.phase).toBe("paused");
    expect(nextTimerAt(s)).toBe(55_000 + JUDGE_GONE_MS);
    onPresence(s, "p2", false, 64_000, "kicked");
    expect(s.phase).toBe("paused"); // p4 is still under 10 s
    onPresence(s, "p4", false, 64_500, "kicked");
    expect(s).toMatchObject({ phase: "podium", phaseEndsAt: 64_500 + PODIUM_MS });
  });

  it("ends instead of pausing for ever when kicks leave fewer than 3 players who could come back", () => {
    const s = start({ n: 3 });
    onPresence(s, "p3", false, 1_000, "kicked");
    onTimer(s, 60_000); // no answers → notice
    expect(s.phase).toBe("notice");
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s).toMatchObject({ phase: "podium", phaseEndsAt: 60_000 + NOTICE_MS + PODIUM_MS });
  });

  it("a judge back after the crowd-pick time, before the alarm ran, is too late: the crowd pick stands", () => {
    const s = toPick(start({ n: 4 }));
    onPresence(s, "p1", false, 4_000);
    const crowdAt = nextTimerAt(s)!;
    onPresence(s, "p1", true, crowdAt + 500);
    expect(s.phase).toBe("score");
    expect(s.crowd).toBe(true);
  });
});

describe("a judge offline before their round", () => {
  it("skips the round of a judge offline for 10 s or more", () => {
    const s = start({ n: 4 });
    onPresence(s, "p2", false, 10_000); // p2 judges round 2
    onTimer(s, 60_000); // no answers → notice
    onTimer(s, 60_000 + NOTICE_MS); // round 2 would start: p2 gone 53 s
    expect(s).toMatchObject({ phase: "notice", notice: "skipped", round: 1 });
  });

  it("starts the round of a judge offline for less than 10 s, under the mid-round rules", () => {
    const s = start({ n: 4 });
    onTimer(s, 60_000);
    onPresence(s, "p2", false, 60_000 + NOTICE_MS - 5_000);
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s).toMatchObject({ phase: "play", round: 1 });
    expect(judgeOf(s)).toBe("p2");
  });
});

describe("a judge offline during their round", () => {
  it("answers still reveal every 8 s, and a long-gone judge still leaves the last answer 8 s of betting", () => {
    const s = start({ n: 4 });
    onPresence(s, "p1", false, 500);
    playCards(s, others(s), 1_000);
    onTimer(s, 1_000 + REVEAL_STEP_MS);
    onTimer(s, 1_000 + 2 * REVEAL_STEP_MS);
    expect(s.phase).toBe("pick");
    const last = 1_000 + 2 * REVEAL_STEP_MS;
    expect(pickDeadline(s)).toBe(last + REVEAL_STEP_MS);
    onTimer(s, last + REVEAL_STEP_MS);
    expect(s).toMatchObject({ phase: "score", crowd: true });
  });

  it("a drop during the pick moves the crowd pick to drop + 10 s, and never past the pick deadline", () => {
    const s = toPick(start({ n: 4 }), 1_000); // last reveal at 3 000
    onPresence(s, "p1", false, 20_000);
    expect(pickDeadline(s)).toBe(30_000);
    const t = toPick(start({ n: 4 }), 1_000);
    onPresence(t, "p1", false, 3_000 + PICK_MS - 2_000);
    expect(pickDeadline(t)).toBe(3_000 + PICK_MS);
  });

  it("a judge who comes back in time picks as usual, and the deadline returns to normal", () => {
    const s = toPick(start({ n: 4 }), 1_000);
    onPresence(s, "p1", false, 10_000);
    onPresence(s, "p1", true, 15_000);
    expect(pickDeadline(s)).toBe(3_000 + PICK_MS);
    onTimer(s, 21_000); // past the old crowd-pick time: nothing happens
    expect(s.phase).toBe("pick");
    onPick(s, "p1", "0", 22_000);
    expect(s).toMatchObject({ phase: "score", crowd: false, winner: 0 });
  });

  it("a kicked judge mid-round is crowd-picked under the same rule", () => {
    const s = toPick(start({ n: 4 }), 1_000);
    onPresence(s, "p1", false, 4_000, "kicked");
    expect(pickDeadline(s)).toBe(4_000 + JUDGE_GONE_MS);
  });
});
