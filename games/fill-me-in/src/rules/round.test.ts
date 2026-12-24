import { describe, expect, it } from "vitest";
import {
  JUDGE_GONE_MS, NOTICE_MS, PICK_MS, PODIUM_MS, REVEAL_STEP_MS, SCORE_MS,
} from "./constants";
import {
  beginRound, crowdPick, endPlay, judgeGone, judgeOf, newGame, nextTimerAt, nothingPlayable,
  onBet, onPick, onPlay, onReveal, onSkip, onTimer, pickDeadline,
} from "./round";
import { answers, cardIds, others, players, playCards, posOf, prompts, start, toPick } from "./testkit";
import type { FillState } from "./types";

const snapshot = (s: FillState) => structuredClone(s);

describe("setup, judge rotation and game length", () => {
  it("starts round 1 in play with p1 judging and the play-time deadline", () => {
    const s = start({ n: 4, now: 5_000, settings: { playTime: 45, writeIns: 3 } });
    expect(s.phase).toBe("play");
    expect(judgeOf(s)).toBe("p1");
    expect(s.phaseEndsAt).toBe(5_000 + 45_000);
    expect(s.rounds).toBe(4);
    expect(s.writeInsLeft).toEqual({ p1: 3, p2: 3, p3: 3, p4: 3 });
    expect(s.scores).toEqual({ p1: 0, p2: 0, p3: 0, p4: 0 });
  });

  it("passes the judge role in seat order and lasts players × judge turns rounds", () => {
    let s = start({ n: 4, settings: { judgeTurns: 2 } });
    expect(s.rounds).toBe(8);
    const judges: string[] = [];
    for (let t = 1; s.phase !== "podium" && t < 50; t++) {
      judges.push(judgeOf(s));
      s = onSkip(s, t * 10); // skip → notice
      s = onSkip(s, t * 10 + 1); // end the notice early → next round
    }
    expect(judges).toEqual(["p1", "p2", "p3", "p4", "p1", "p2", "p3", "p4"]);
    expect(nextTimerAt(s)).toBe(s.phaseEndsAt);
    s = onTimer(s, s.phaseEndsAt! + 1);
    expect(s.phase).toBe("over");
  });

  it("plays fewer rounds only when setup got fewer prompts than players × judge turns", () => {
    const s = newGame(players(4), { decks: "all", judgeTurns: 1, playTime: 60, writeIns: 2 }, 1, 0, { prompts: prompts([1, 1]), answers: answers(50) });
    expect(s.rounds).toBe(2);
  });
});

describe("playing an answer", () => {
  it("needs exactly one entry per blank, kept in blank order, and one entry for a no-blank prompt", () => {
    const s = start({ n: 4, blanks: [2, 0, 1, 1] });
    const [a, b] = cardIds(s, "p2", 2);
    expect(onPlay(s, "p2", [{ card: a! }], 1).rejected).toBe("bad_count");
    expect(onPlay(s, "p2", [{ card: b! }, { card: a! }], 1).rejected).toBeUndefined();
    expect(s.plays[0]!.entries).toEqual([{ card: Number(b) }, { card: Number(a) }]);

    const t = start({ n: 4, blanks: [0, 1, 1, 1] });
    expect(onPlay(t, "p2", cardIds(t, "p2", 2).map((card) => ({ card })), 1).rejected).toBe("bad_count");
    expect(onPlay(t, "p2", [{ card: cardIds(t, "p2")[0]! }], 1).rejected).toBeUndefined();
  });

  it("only takes distinct cards from the player's own hand", () => {
    const s = start({ n: 4, blanks: [2, 1, 1, 1] });
    const [mine] = cardIds(s, "p2");
    const [theirs] = cardIds(s, "p3");
    expect(onPlay(s, "p2", [{ card: mine! }, { card: mine! }], 1).rejected).toBe("dup_card");
    expect(onPlay(s, "p2", [{ card: mine! }, { card: theirs! }], 1).rejected).toBe("bad_card");
    expect(onPlay(s, "p2", [{ card: mine! }, { card: "9999" }], 1).rejected).toBe("bad_card");
  });

  it("mixes cards and write-ins; each write-in costs one from the budget, and the play takes its cards out of the hand", () => {
    const s = start({ n: 4, blanks: [3, 1, 1, 1], settings: { writeIns: 2 } });
    const [c] = cardIds(s, "p2");
    expect(onPlay(s, "p2", [{ writeIn: "Answer A." }, { card: c! }, { writeIn: "  Answer\nB.  " }], 1).rejected).toBeUndefined();
    expect(s.plays[0]!.entries).toEqual([{ writeIn: "Answer A." }, { card: Number(c) }, { writeIn: "Answer B." }]);
    expect(s.writeInsLeft.p2).toBe(0);
    expect(s.hands.p2).toHaveLength(6);
    expect(s.hands.p2).not.toContain(Number(c));
  });

  it("refuses write-ins past the budget", () => {
    const s = start({ n: 4, blanks: [2, 1, 1, 1], settings: { writeIns: 1 } });
    expect(onPlay(s, "p2", [{ writeIn: "Answer A." }, { writeIn: "Answer B." }], 1).rejected).toBe("no_write_ins");
    const none = start({ n: 4, settings: { writeIns: 0 } });
    expect(onPlay(none, "p2", [{ writeIn: "Answer A." }], 1).rejected).toBe("no_write_ins");
  });

  it("write-in edges: counted in code points, blank text refused, markup kept literally (Review Focus 4)", () => {
    const ok = (text: string) => {
      const s = start({ n: 4 });
      const r = onPlay(s, "p2", [{ writeIn: text }], 1);
      return r.rejected === undefined ? (s.plays[0]!.entries[0] as { writeIn: string }).writeIn : null;
    };
    expect(ok("🦊🦊🦊")).toBe("🦊🦊🦊");
    expect(ok("👨‍👩‍👧")).toBe("👨‍👩‍👧");
    expect(ok("a".repeat(79) + "😀")).toBe("a".repeat(79) + "😀");
    expect(ok("a".repeat(80) + "😀")).toBeNull();
    expect(ok("   \n\t ")).toBeNull();
    expect(ok("​​")).toBeNull();
    expect(ok("<b>hi</b>")).toBe("<b>hi</b>");
    expect(ok("Answer\u0007 one\n\ntwo")).toBe("Answer one two");
  });

  it("a second play is refused and changes nothing (Review Focus 3)", () => {
    const s = start({ n: 4 });
    onPlay(s, "p2", [{ card: cardIds(s, "p2")[0]! }], 1);
    const before = snapshot(s);
    const r = onPlay(s, "p2", [{ writeIn: "Answer again." }], 2);
    expect(r).toMatchObject({ quiet: true, rejected: "already_played" });
    expect(s).toEqual(before);
  });

  it("refuses the judge, players who aren't seated, and plays outside the play phase, without changing anything", () => {
    const s = start({ n: 4 });
    const before = snapshot(s);
    expect(onPlay(s, "p1", [{ card: cardIds(s, "p1")[0]! }], 1).rejected).toBe("is_judge");
    expect(onPlay(s, "zz", [{ writeIn: "Answer." }], 1).rejected).toBe("not_seated");
    expect(s).toEqual(before);
    const r = start({ n: 4 });
    playCards(r, others(r));
    expect(onPlay(r, "p2", [{ writeIn: "Answer." }], 2).rejected).toBe("wrong_phase");
  });
});

describe("the end of the play phase", () => {
  it("ends early once at least one has played and every connected non-judge has", () => {
    const s = start({ n: 4 });
    playCards(s, ["p2", "p3"]);
    expect(s.phase).toBe("play"); // p4 is connected and hasn't played
    const t = start({ n: 4 });
    t.connected.p4 = false;
    playCards(t, ["p2", "p3"], 2_000);
    expect(t.phase).toBe("reveal");
  });

  it("never ends early on zero plays, even with every non-judge offline", () => {
    const s = start({ n: 4 });
    for (const id of ["p2", "p3", "p4"]) s.connected[id] = false;
    expect(nextTimerAt(s)).toBe(60_000);
    onTimer(s, 59_999);
    expect(s.phase).toBe("play");
  });

  it("at the deadline, the players who didn't play sit the round out", () => {
    const s = start({ n: 4 });
    playCards(s, ["p2", "p3"]);
    onTimer(s, 60_000);
    expect(s.phase).toBe("reveal");
    expect(s.plays.map((p) => p.playerId)).toEqual(["p2", "p3"]);
  });

  it("no answers: the 'No answers' notice shows for 3 s and the round counts", () => {
    const s = start({ n: 4 });
    onTimer(s, 60_000);
    expect(s.phase).toBe("notice");
    expect(s.notice).toBe("noAnswers");
    expect(s.phaseEndsAt).toBe(60_000 + NOTICE_MS);
    onTimer(s, 60_000 + NOTICE_MS);
    expect(s.round).toBe(1);
    expect(s.phase).toBe("play");
  });

  it("one answer: it is revealed and wins at once (+3), with no betting", () => {
    const s = start({ n: 4 });
    playCards(s, ["p3"]);
    onTimer(s, 60_000);
    expect(s.phase).toBe("score");
    expect(s.revealed).toBe(1);
    expect(s.winner).toBe(0);
    expect(s.crowd).toBe(false);
    expect(s.scores.p3).toBe(3);
    expect(s.gained).toEqual({ p3: 3 });
  });

  it("two answers: the judge picks as usual, but betting is off", () => {
    const s = start({ n: 4 });
    playCards(s, ["p2", "p3"]);
    onTimer(s, 60_000);
    expect(s.phase).toBe("reveal");
    expect(onBet(s, "p4", "0").rejected).toBe("no_betting");
  });
});

describe("the reveal", () => {
  it("shows the first answer at once, then one per Next from the judge, then the pick starts", () => {
    const s = start({ n: 4 });
    playCards(s, others(s), 1_000);
    expect(s).toMatchObject({ phase: "reveal", revealed: 1, lastRevealAt: 1_000, phaseEndsAt: 1_000 + REVEAL_STEP_MS });
    expect(onReveal(s, "p2", 1_500).rejected).toBe("not_judge");
    onReveal(s, "p1", 2_000);
    expect(s).toMatchObject({ revealed: 2, lastRevealAt: 2_000, phaseEndsAt: 2_000 + REVEAL_STEP_MS });
    onReveal(s, "p1", 3_000);
    expect(s).toMatchObject({ phase: "pick", revealed: 3, phaseEndsAt: 3_000 + PICK_MS });
    expect(onReveal(s, "p1", 3_500).rejected).toBe("wrong_phase");
  });

  it("reveals the next answer by itself 8 s after the previous one", () => {
    const s = start({ n: 4 });
    playCards(s, others(s), 1_000);
    expect(nextTimerAt(s)).toBe(9_000);
    onTimer(s, 9_000);
    expect(s.revealed).toBe(2);
    onTimer(s, 17_000);
    expect(s.phase).toBe("pick");
    expect(pickDeadline(s)).toBe(17_000 + PICK_MS);
  });

  it("orders answers by the seeded shuffle, not by seat or submission", () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const s = start({ n: 5, seed });
      playCards(s, others(s));
      orders.add(s.order.join(","));
    }
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe("betting", () => {
  it("opens as each answer appears: only revealed answers, never your own, and never the judge", () => {
    const s = start({ n: 4 });
    playCards(s, others(s), 1_000);
    const own = posOf(s, "p2");
    expect(onBet(s, "p2", "2").rejected).toBe("bad_answer"); // not revealed yet
    expect(onBet(s, "p1", "0").rejected).toBe("is_judge");
    if (own === 0) expect(onBet(s, "p2", "0").rejected).toBe("own_answer");
    toPick(s, 2_000);
    expect(onBet(s, "p2", String(own)).rejected).toBe("own_answer");
    const other = own === 0 ? 1 : 0;
    expect(onBet(s, "p2", String(other)).rejected).toBeUndefined();
    expect(s.bets.p2).toBe(other);
  });

  it("lets a player change their bet until the pick, and closes at the pick", () => {
    const s = toPick(start({ n: 4 }));
    const choices = [0, 1, 2].filter((p) => p !== posOf(s, "p3"));
    onBet(s, "p3", String(choices[0]));
    onBet(s, "p3", String(choices[1]));
    expect(onBet(s, "p3", String(choices[1]))).toMatchObject({ rejected: "same_bet", quiet: true });
    expect(s.bets.p3).toBe(choices[1]);
    onPick(s, "p1", "0", 10_000);
    expect(onBet(s, "p3", String(choices[0])).rejected).toBe("wrong_phase");
  });

  it("lets players who sat out bet on any revealed answer", () => {
    const s = start({ n: 5 });
    playCards(s, ["p2", "p3", "p4"]);
    onTimer(s, 60_000);
    expect(onBet(s, "p5", "0").rejected).toBeUndefined();
  });

  it("never happens in a 3-player game: two answers at most", () => {
    const s = toPick(start({ n: 3 }));
    expect(s.order).toHaveLength(2);
    expect(onBet(s, "p2", String(posOf(s, "p3"))).rejected).toBe("no_betting");
  });
});

describe("the pick and scoring", () => {
  it("only the judge picks, only once every answer is revealed", () => {
    const s = start({ n: 4 });
    playCards(s, others(s), 1_000);
    expect(onPick(s, "p1", "0", 1_500).rejected).toBe("wrong_phase");
    toPick(s, 2_000);
    expect(onPick(s, "p2", "0", 5_000).rejected).toBe("not_judge");
    expect(onPick(s, "p1", "7", 5_000).rejected).toBe("bad_answer");
  });

  it("gives the winning author +3 and each correct bet +1; wrong bets get nothing", () => {
    const s = toPick(start({ n: 4 }));
    const win = posOf(s, "p2");
    onBet(s, "p3", String(win)); // right
    onBet(s, "p4", String(posOf(s, "p3"))); // wrong
    onPick(s, "p1", String(win), 10_000);
    expect(s.phase).toBe("score");
    expect(s.phaseEndsAt).toBe(10_000 + SCORE_MS);
    expect(s.scores).toEqual({ p1: 0, p2: 3, p3: 1, p4: 0 });
    expect(s.gained).toEqual({ p2: 3, p3: 1 });
  });

  it("crowd pick at the deadline: the answer with the most bets wins, and its bettors still score", () => {
    const s = start({ n: 6 });
    playCards(s, others(s), 1_000);
    toPick(s, 2_000);
    const target = posOf(s, "p2");
    for (const id of ["p3", "p4", "p5"]) onBet(s, id, String(target));
    const deadline = pickDeadline(s);
    onTimer(s, deadline);
    expect(s).toMatchObject({ phase: "score", winner: target, crowd: true });
    expect(s.scores.p2).toBe(3);
    for (const id of ["p3", "p4", "p5"]) expect(s.scores[id]).toBe(1);
  });

  it("breaks a crowd-pick tie with the game's seeded random", () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const s = toPick(start({ n: 5, seed }));
      const a = [0, 1, 2, 3].filter((p) => p !== posOf(s, "p2") && p !== posOf(s, "p3"));
      onBet(s, "p2", String(a[0]));
      onBet(s, "p3", String(a[1]));
      const again = structuredClone(s);
      crowdPick(s, 99_000);
      crowdPick(again, 99_000);
      expect(s.winner).toBe(again.winner); // deterministic for a seed
      expect([a[0], a[1]]).toContain(s.winner);
      outcomes.add(s.winner === a[0] ? "first" : "second");
    }
    expect(outcomes).toEqual(new Set(["first", "second"])); // either tied answer can win
  });

  it("ends with no winner when the pick times out and nobody bet", () => {
    const s = toPick(start({ n: 4 }));
    onTimer(s, pickDeadline(s));
    expect(s).toMatchObject({ phase: "score", winner: null, crowd: true, gained: {} });
    expect(Object.values(s.scores)).toEqual([0, 0, 0, 0]);
  });

  it("discards the played cards and refills hands at the score; write-ins never enter the piles", () => {
    const s = start({ n: 4, answers: 100 });
    const played = [cardIds(s, "p2")[0]!, cardIds(s, "p3")[0]!].map(Number);
    playCards(s, ["p2", "p3"], 1_000);
    onPlay(s, "p4", [{ writeIn: "Answer W." }], 1_000);
    toPick(s, 2_000);
    onPick(s, "p1", "0", 5_000);
    expect(s.discard.sort()).toEqual(played.sort());
    for (const id of ["p1", "p2", "p3", "p4"]) expect(s.hands[id]).toHaveLength(7);
  });

  it("moves on to the next round, and the next judge, 6 s after the score", () => {
    const s = toPick(start({ n: 4 }));
    onPick(s, "p1", "0", 5_000);
    onTimer(s, 5_000 + SCORE_MS);
    expect(s).toMatchObject({ phase: "play", round: 1, plays: [], bets: {}, winner: null });
    expect(judgeOf(s)).toBe("p2");
  });
});

describe("notices and host Skip", () => {
  it("skipping during play returns played cards, refunds write-ins and reveals nothing", () => {
    const s = start({ n: 4 });
    const hand = [...s.hands.p2!];
    playCards(s, ["p2"]);
    onPlay(s, "p3", [{ writeIn: "Answer W." }], 1);
    onSkip(s, 2_000);
    expect(s).toMatchObject({ phase: "notice", notice: "skipped", plays: [], order: [], revealed: 0, phaseEndsAt: 2_000 + NOTICE_MS });
    expect([...s.hands.p2!].sort()).toEqual(hand.sort());
    expect(s.writeInsLeft.p3).toBe(2);
  });

  it("skipping during reveal or pick voids the bets and gives no points", () => {
    for (const phase of ["reveal", "pick"] as const) {
      const s = start({ n: 4 });
      if (phase === "reveal") playCards(s, others(s), 1_000);
      else toPick(s);
      onBet(s, "p2", String(posOf(s, "p2") === 0 ? 1 : 0));
      onSkip(s, 30_000);
      expect(s).toMatchObject({ phase: "notice", notice: "skipped", bets: {}, winner: null });
      expect(Object.values(s.scores)).toEqual([0, 0, 0, 0]);
      for (const id of ["p1", "p2", "p3", "p4"]) expect(s.hands[id]).toHaveLength(7);
    }
  });

  it("skipping during the score ends it early and the points stand", () => {
    const s = toPick(start({ n: 4 }));
    const author = s.plays[s.order[0]!]!.playerId;
    onPick(s, "p1", "0", 5_000);
    onSkip(s, 6_000);
    expect(s.phase).toBe("play");
    expect(s.scores[author]).toBe(3);
  });

  it("a notice lasts 3 s, Skip ends it early, and the pause check runs after it", () => {
    const s = start({ n: 4 });
    onSkip(s, 1_000);
    expect(nextTimerAt(s)).toBe(1_000 + NOTICE_MS);
    s.connected.p3 = false;
    s.connected.p4 = false;
    s.offlineSince.p3 = 1_500;
    s.offlineSince.p4 = 1_500;
    onSkip(s, 2_000); // the notice ends early; only 2 are connected now
    expect(s.phase).toBe("paused");
  });

  it("Skip does nothing while paused, and ends the podium", () => {
    const s = start({ n: 4 });
    s.phase = "paused";
    s.phaseEndsAt = null;
    expect(onSkip(s, 1_000).phase).toBe("paused");
    s.phase = "podium";
    s.phaseEndsAt = 1_000 + PODIUM_MS;
    expect(onSkip(s, 2_000).phase).toBe("over");
  });
});

describe("round start: pausing, skipped judges and ending (formulas; Task 9 drives them through presence)", () => {
  it("a judge is gone when kicked, or offline for 10 s or more", () => {
    const s = start({ n: 4 });
    s.connected.p2 = false;
    s.offlineSince.p2 = 1_000;
    expect(judgeGone(s, "p2", 1_000 + JUDGE_GONE_MS - 1)).toBe(false);
    expect(judgeGone(s, "p2", 1_000 + JUDGE_GONE_MS)).toBe(true);
    s.kicked.push("p3");
    s.connected.p3 = false;
    s.offlineSince.p3 = 5_000;
    expect(judgeGone(s, "p3", 5_000)).toBe(true);
  });

  it("skips a gone judge's round with the 'Round skipped' notice; the round counts", () => {
    const s = start({ n: 4 });
    s.round = 1; // p2 judges next
    s.connected.p2 = false;
    s.offlineSince.p2 = 0;
    beginRound(s, JUDGE_GONE_MS);
    expect(s).toMatchObject({ phase: "notice", notice: "skipped", round: 1 });
    onTimer(s, JUDGE_GONE_MS + NOTICE_MS);
    expect(s.round).toBe(2);
    expect(judgeOf(s)).toBe("p3");
    expect(s.phase).toBe("play");
  });

  it("starts the round normally when the judge has been offline for less than 10 s", () => {
    const s = start({ n: 4 });
    s.round = 1;
    s.connected.p2 = false;
    s.offlineSince.p2 = 0;
    beginRound(s, JUDGE_GONE_MS - 1);
    expect(s.phase).toBe("play");
  });

  it("pauses below 3 connected, re-arming the end check for the next offline judge's 10 s mark", () => {
    const s = start({ n: 4 });
    s.connected.p3 = false;
    s.connected.p4 = false;
    s.offlineSince.p3 = 1_000;
    s.offlineSince.p4 = 4_000;
    s.round = 1;
    beginRound(s, 5_000);
    expect(s.phase).toBe("paused");
    // Remaining rounds are judged by p2, p3, p4: the next end check is p3's 10 s mark.
    expect(nextTimerAt(s)).toBe(1_000 + JUDGE_GONE_MS);
  });

  it("ends instead of pausing when every remaining round's judge is gone", () => {
    const s = start({ n: 4 });
    s.round = 2; // p3 and p4 judge the last two rounds
    for (const id of ["p3", "p4"]) {
      s.connected[id] = false;
      s.offlineSince[id] = 0;
    }
    expect(nothingPlayable(s, JUDGE_GONE_MS)).toBe(true);
    beginRound(s, JUDGE_GONE_MS);
    expect(s.phase).toBe("podium");
    expect(s.phaseEndsAt).toBe(JUDGE_GONE_MS + PODIUM_MS);
  });

  it("the crowd-pick time follows an offline judge: later of last reveal + 8 s and drop + 10 s, never after the deadline", () => {
    const s = toPick(start({ n: 4 }), 1_000); // last reveal at 3 000
    const normal = 3_000 + PICK_MS;
    expect(pickDeadline(s)).toBe(normal);
    s.connected.p1 = false;
    s.offlineSince.p1 = 0; // long gone: the last answer still gets 8 s of betting
    expect(pickDeadline(s)).toBe(3_000 + REVEAL_STEP_MS);
    s.offlineSince.p1 = 20_000;
    expect(pickDeadline(s)).toBe(20_000 + JUDGE_GONE_MS);
    s.offlineSince.p1 = normal - 1_000;
    expect(pickDeadline(s)).toBe(normal);
  });
});

describe("timers", () => {
  it("has no timer once over", () => {
    const s = start({ n: 4 });
    s.phase = "over";
    s.phaseEndsAt = null;
    expect(nextTimerAt(s)).toBeNull();
  });

  it("runs a late step at the time it is called, then waits for the next one", () => {
    const s = start({ n: 4 });
    playCards(s, others(s), 1_000);
    onTimer(s, 20_000); // the auto reveal was due at 9 000; the alarm fired late
    expect(s).toMatchObject({ phase: "reveal", revealed: 2, lastRevealAt: 20_000, phaseEndsAt: 20_000 + REVEAL_STEP_MS });
  });

  it("ends the play phase through endPlay the same way the timer does", () => {
    const s = start({ n: 4 });
    playCards(s, ["p2", "p3"]);
    endPlay(s, 30_000);
    expect(s).toMatchObject({ phase: "reveal", lastRevealAt: 30_000 });
  });
});
