import { describe, expect, it } from "vitest";
import type { FillView, Phase, ViewPlayer } from "../rules/types";
import { soundCues, soundSnap, timerFor } from "./phase";

const player = (id: string, over: Partial<ViewPlayer> = {}): ViewPlayer => ({
  id,
  name: `Player ${id}`,
  avatar: { emoji: "🐙", color: "#7f5af0" },
  score: 0,
  connected: true,
  played: false,
  judge: false,
  ...over,
});

const view = (over: Partial<FillView> = {}): FillView => ({
  phase: "play",
  paused: false,
  deadline: 70_000,
  deadlineMs: 60_000,
  nextRevealAt: null,
  round: 1,
  rounds: 3,
  judgeId: "j",
  prompt: { text: "Prompt 1 ___.", blanks: 1 },
  players: [player("j", { judge: true }), player("a"), player("b")],
  answerCount: 0,
  revealed: [],
  betting: false,
  betCount: 0,
  notice: null,
  result: null,
  podium: null,
  you: null,
  ...over,
});

describe("timerFor", () => {
  it("runs the ring in play and pick from the view's deadline", () => {
    expect(timerFor(view())).toEqual({ endsAt: 70_000, totalMs: 60_000 });
    expect(timerFor(view({ phase: "pick", deadline: 90_000, deadlineMs: 45_000 }))).toEqual({ endsAt: 90_000, totalMs: 45_000 });
  });

  it("shows nothing in the other phases, even if a deadline were set", () => {
    const others: Phase[] = ["reveal", "score", "notice", "paused", "podium", "over"];
    for (const phase of others) expect(timerFor(view({ phase }))).toBeNull();
  });

  it("shows nothing when the view has no deadline", () => {
    expect(timerFor(view({ deadline: null, deadlineMs: null }))).toBeNull();
    expect(timerFor(view({ deadline: 70_000, deadlineMs: null }))).toBeNull();
    expect(timerFor(view({ deadline: null, deadlineMs: 60_000 }))).toBeNull();
  });
});

describe("soundCues", () => {
  const cues = (a: FillView, b: FillView) => soundCues(soundSnap(a), soundSnap(b));

  it("plays the card sound when another player's played flag turns on", () => {
    const before = view();
    const after = view({ players: [player("j", { judge: true }), player("a", { played: true }), player("b")] });
    expect(cues(before, after)).toEqual(["card"]);
  });

  it("stays quiet for your own play, which shows up in `you` as well as the flag", () => {
    const you = (played: string[] | null) => ({ hand: [], writeInsLeft: 2, judging: false, played, bet: null });
    const before = view({ you: you(null) });
    const own = view({ you: you(["Answer 1."]), players: [player("j", { judge: true }), player("a", { played: true }), player("b")] });
    expect(cues(before, own)).toEqual([]);
    const both = view({ you: you(["Answer 1."]), players: [player("j", { judge: true }), player("a", { played: true }), player("b", { played: true })] });
    expect(cues(before, both)).toEqual(["card"]);
  });

  it("does not repeat for a flag that was already on", () => {
    const v = view({ players: [player("j", { judge: true }), player("a", { played: true }), player("b")] });
    expect(cues(v, v)).toEqual([]);
  });

  it("plays the pop when a new answer is revealed, and not when the list is unchanged", () => {
    const one = view({ phase: "reveal", revealed: [{ id: "0", parts: ["Answer 1."] }] });
    const two = view({ phase: "reveal", revealed: [{ id: "0", parts: ["Answer 1."] }, { id: "1", parts: ["Answer 2."] }] });
    expect(cues(view({ phase: "reveal" }), one)).toEqual(["pop"]);
    expect(cues(one, two)).toEqual(["pop"]);
    expect(cues(two, two)).toEqual([]);
  });

  it("plays the fanfare when score begins with a winner, and not without one", () => {
    const result = (winnerId: string | null) => ({ winnerId, crowd: false, authors: {}, bets: {}, gained: {} });
    const pick = view({ phase: "pick" });
    expect(cues(pick, view({ phase: "score", result: result("0") }))).toEqual(["fanfare"]);
    expect(cues(pick, view({ phase: "score", result: result(null) }))).toEqual([]);
    // Already in score: a later view of the same phase doesn't play it again.
    const score = view({ phase: "score", result: result("0") });
    expect(cues(score, score)).toEqual([]);
  });

  it("stays quiet when a new round resets the lists", () => {
    const end = view({
      phase: "score",
      round: 1,
      revealed: [{ id: "0", parts: ["Answer 1."] }],
      players: [player("j", { judge: true }), player("a", { played: true }), player("b")],
    });
    const next = view({ phase: "play", round: 2 });
    expect(cues(end, next)).toEqual([]);
  });

  it("stays quiet when a skipped round clears the played flags", () => {
    const before = view({ players: [player("j", { judge: true }), player("a", { played: true }), player("b")] });
    expect(cues(before, view({ phase: "notice", prompt: null, notice: "skipped" }))).toEqual([]);
  });
});
