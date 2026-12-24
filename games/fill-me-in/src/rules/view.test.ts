import type { Viewer } from "@party/shared";
import { describe, expect, it } from "vitest";
import { PICK_MS, REVEAL_STEP_MS } from "./constants";
import { onPresence } from "./presence";
import { onBet, onPick, onSkip, onTimer } from "./round";
import { others, playCards, posOf, start, toPick } from "./testkit";
import { view } from "./view";

const TV: Viewer = { kind: "screen" };
const as = (playerId: string): Viewer => ({ kind: "player", playerId });

describe("view: who sees what", () => {
  it("gives the TV and a spectator the same view, with no `you`", () => {
    const s = toPick(start({ n: 4 }));
    expect(view(s, TV).you).toBeNull();
    expect(view(s, as("late-joiner"))).toEqual(view(s, TV));
  });

  it("gives a player their hand, write-ins left, judging flag, own answer and own bet", () => {
    const s = start({ n: 4 });
    playCards(s, ["p2"], 1_000);
    const v = view(s, as("p2"));
    expect(v.you).toMatchObject({ writeInsLeft: 2, judging: false, bet: null });
    expect(v.you!.hand).toHaveLength(6);
    expect(v.you!.hand[0]).toEqual({ id: String(s.hands.p2![0]), text: s.cards.answers[s.hands.p2![0]!] });
    expect(v.you!.played).toEqual([s.cards.answers[(s.plays[0]!.entries[0] as { card: number }).card]]);
    expect(view(s, as("p1")).you!.judging).toBe(true);
  });

  it("shows who has played (yes/no) to everyone, and the judge", () => {
    const s = start({ n: 4 });
    playCards(s, ["p3"], 1_000);
    const v = view(s, TV);
    expect(v.players.map((p) => [p.id, p.played, p.judge])).toEqual([
      ["p1", false, true], ["p2", false, false], ["p3", true, false], ["p4", false, false],
    ]);
    expect(v.answerCount).toBe(1);
    expect(v.revealed).toEqual([]);
  });

  it("hides unrevealed answers, authors and other players' bets until the pick", () => {
    const s = start({ n: 5 });
    playCards(s, others(s), 1_000); // 4 answers, 1 revealed
    const target = 0;
    const bettor = ["p2", "p3", "p4", "p5"].find((id) => posOf(s, id) !== target)!;
    onBet(s, bettor, String(target));
    for (const v of [view(s, TV), view(s, as("p1")), view(s, as(bettor === "p2" ? "p3" : "p2"))]) {
      expect(v.revealed.map((a) => a.id)).toEqual(["0"]);
      expect(v.result).toBeNull();
      expect(v.betCount).toBe(1);
      expect(v.you?.bet ?? null).toBeNull();
    }
    expect(view(s, as(bettor)).you!.bet).toBe("0");
    // No hidden text leaks: the three unrevealed answers appear in nobody's view.
    const hidden = s.order.slice(1).map((i) => s.cards.answers[(s.plays[i]!.entries[0] as { card: number }).card]!);
    for (const viewer of [TV, as("p1"), as("p2"), as("p5")]) {
      const json = JSON.stringify(view(s, viewer));
      for (const text of hidden) {
        const author = s.plays.find((p) => s.cards.answers[(p.entries[0] as { card: number }).card] === text)!.playerId;
        if (viewer.kind === "player" && viewer.playerId === author) continue; // your own answer is in `you.played`
        expect(json).not.toContain(text);
      }
    }
  });

  it("marks only your own revealed answer as `mine`", () => {
    const s = toPick(start({ n: 4 }));
    const mine = view(s, as("p3")).revealed.filter((a) => a.mine);
    expect(mine.map((a) => a.id)).toEqual([String(posOf(s, "p3"))]);
    expect(view(s, TV).revealed.some((a) => a.mine)).toBe(false);
    expect(view(s, as("p1")).revealed.some((a) => a.mine)).toBe(false);
  });

  it("never carries the card piles or other players' hands", () => {
    const s = start({ n: 4 });
    const v = view(s, as("p2"));
    const json = JSON.stringify(v);
    for (const id of ["p1", "p3", "p4"]) for (const c of s.hands[id]!) expect(json).not.toContain(`"${s.cards.answers[c]}"`);
    for (const c of s.draw.slice(-5)) expect(json).not.toContain(`"${s.cards.answers[c]}"`);
    expect(Object.keys(v)).not.toContain("draw");
  });

  it("after the pick, shows the winner, every author, every bet and the points gained", () => {
    const s = toPick(start({ n: 4 }));
    const win = posOf(s, "p2");
    onBet(s, "p3", String(win));
    onPick(s, "p1", String(win), 10_000);
    const r = view(s, TV).result!;
    expect(r.winnerId).toBe(String(win));
    expect(r.crowd).toBe(false);
    expect(Object.keys(r.authors).sort()).toEqual(["0", "1", "2"]);
    expect(r.authors[String(win)]).toBe("p2");
    expect(r.bets).toEqual({ p3: String(win) });
    expect(r.gained).toEqual({ p2: 3, p3: 1 });
    expect(view(s, TV).revealed).toHaveLength(3);
  });

  it("a skipped round reveals nothing: no answers, authors, bets or prompt", () => {
    const s = start({ n: 5 });
    playCards(s, others(s), 1_000);
    onBet(s, "p2", "0");
    onSkip(s, 2_000);
    for (const viewer of [TV, as("p2"), as("p1")]) {
      const v = view(s, viewer);
      expect(v).toMatchObject({ phase: "notice", notice: "skipped", revealed: [], result: null, prompt: null, betCount: 0, answerCount: 0 });
      expect(v.players.every((p) => !p.played)).toBe(true);
      if (v.you) expect(v.you).toMatchObject({ played: null, bet: null });
    }
  });
});

describe("view: answer ids", () => {
  it("gives every viewer the same id for the same answer", () => {
    const s = toPick(start({ n: 5 }));
    const byId = (v: ReturnType<typeof view>) => Object.fromEntries(v.revealed.map((a) => [a.id, a.parts]));
    const tv = byId(view(s, TV));
    for (const id of ["p1", "p2", "p3", "p4", "p5"]) expect(byId(view(s, as(id)))).toEqual(tv);
  });

  it("uses reveal positions, not seat or submission order", () => {
    let differs = false;
    for (let seed = 1; seed <= 20 && !differs; seed++) {
      const s = toPick(start({ n: 5, seed }));
      const ids = view(s, TV).revealed.map((a) => a.id);
      expect(ids).toEqual(["0", "1", "2", "3"]);
      // The author of answer "0" isn't always the first to submit (p2).
      differs = posOf(s, "p2") !== 0;
    }
    expect(differs).toBe(true);
  });
});

describe("view: deadlines and phases", () => {
  it("counts down to the play deadline, then the auto reveal, then the pick deadline", () => {
    const s = start({ n: 4, now: 0, settings: { playTime: 45 } });
    expect(view(s, TV)).toMatchObject({ phase: "play", deadline: 45_000, deadlineMs: 45_000, nextRevealAt: null });
    playCards(s, others(s), 1_000);
    expect(view(s, TV)).toMatchObject({ phase: "reveal", deadline: null, deadlineMs: null, nextRevealAt: 1_000 + REVEAL_STEP_MS });
    toPick(s, 2_000);
    expect(view(s, TV)).toMatchObject({ phase: "pick", deadline: 3_000 + PICK_MS, deadlineMs: PICK_MS });
  });

  it("follows the crowd-pick time while the judge is offline, and goes back when they return", () => {
    const s = toPick(start({ n: 4 }), 1_000); // last reveal at 3 000
    onPresence(s, "p1", false, 20_000);
    expect(view(s, as("p2"))).toMatchObject({ deadline: 30_000, deadlineMs: 27_000 });
    onPresence(s, "p1", true, 21_000);
    expect(view(s, as("p2")).deadline).toBe(3_000 + PICK_MS);
  });

  it("hides the prompt and the deadline while paused, on a notice and on the podium", () => {
    const s = start({ n: 4 });
    onTimer(s, 60_000); // no answers → notice
    expect(view(s, TV)).toMatchObject({ phase: "notice", notice: "noAnswers", prompt: null, deadline: null });
    s.phase = "paused";
    s.notice = null;
    s.phaseEndsAt = null;
    expect(view(s, TV)).toMatchObject({ phase: "paused", paused: true, prompt: null, deadline: null });
  });

  it("shows the podium with equal scores sharing a place, and keeps kicked players on the board", () => {
    const s = start({ n: 4 });
    Object.assign(s.scores, { p1: 5, p2: 7, p3: 5, p4: 1 });
    onPresence(s, "p4", false, 1_000, "kicked");
    s.phase = "podium";
    s.phaseEndsAt = 99_000;
    s.round = s.rounds;
    const v = view(s, TV);
    expect(v.podium).toEqual([
      { playerId: "p2", place: 1, score: 7 },
      { playerId: "p1", place: 2, score: 5 },
      { playerId: "p3", place: 2, score: 5 },
      { playerId: "p4", place: 4, score: 1 },
    ]);
    expect(v.judgeId).toBe("");
    expect(v.players.find((p) => p.id === "p4")).toMatchObject({ connected: false, score: 1 });
  });

  it("shows the prompt text and blank count during the round", () => {
    const s = start({ n: 4, blanks: [2, 1, 1, 1] });
    expect(view(s, TV).prompt).toEqual({ text: s.cards.prompts[0], blanks: 2 });
    expect(view(s, TV)).toMatchObject({ round: 1, rounds: 4, judgeId: "p1", betting: false });
  });
});
