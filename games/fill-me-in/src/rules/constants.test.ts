import { describe, expect, it } from "vitest";
import * as c from "./constants";

// Pins the spec's numbers so a stray edit shows up as a failing test, not a changed game.
describe("Fill Me In constants", () => {
  it("match the spec", () => {
    expect([c.MIN_PLAYERS, c.MAX_PLAYERS, c.HAND_SIZE, c.MIN_ANSWERS_PER_PLAYER]).toEqual([3, 12, 7, 8]);
    expect([...c.JUDGE_TURNS]).toEqual([1, 2, 3]);
    expect([...c.PLAY_TIMES]).toEqual([45, 60, 90]);
    expect([...c.WRITE_INS]).toEqual([0, 1, 2, 3]);
    expect([c.REVEAL_STEP_MS, c.PICK_MS, c.SCORE_MS, c.NOTICE_MS, c.JUDGE_GONE_MS, c.NEXT_GUARD_MS]).toEqual([8000, 45000, 6000, 3000, 10000, 1000]);
    expect([c.WIN_POINTS, c.BET_POINTS, c.MIN_ANSWERS_FOR_BETS, c.MIN_CONNECTED]).toEqual([3, 1, 3, 3]);
    expect([c.WRITE_IN_MAX, c.MAX_DECK_IDS, c.MAX_DECK_ID_LENGTH, c.SAVE_PART_CARDS]).toEqual([80, 100, 64, 500]);
  });
});
