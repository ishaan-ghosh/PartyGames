import { describe, expect, it } from "vitest";
import { AUCTION_MS, BIDS_MS, DROP_GRACE_MS } from "./constants";
import { onPresence } from "./presence";
import { own, start } from "./testkit";
import { nextTimerAt, onBid, onPass, onSkip, onTimer, startAuction } from "./turn";
import type { LoftyState } from "./types";

const LOT = 6; // Steamhouse, 100
/** p1's turn, with Steamhouse at auction from `now`. */
const auction = (n = 3, now = 0): LoftyState => startAuction(start({ n }), LOT, now);

describe("bidding", () => {
  it("is open to everyone, the lander included, for 15 s", () => {
    const s = auction();
    expect(s).toMatchObject({ phase: "auction", lot: LOT, phaseEndsAt: AUCTION_MS });
    expect(onBid(s, "p2", LOT, 40, 100).rejected).toBeUndefined();
    expect(onBid(s, "p1", LOT, 50, 200).rejected).toBeUndefined();
    expect(s.phase).toBe("auction"); // p3 hasn't bid
    expect(s.auction).toBeNull();
  });

  it("closes once every connected player has bid; the highest pays their bid", () => {
    const s = auction();
    onBid(s, "p1", LOT, 50, 100);
    onBid(s, "p2", LOT, 80, 200);
    onBid(s, "p3", LOT, 0, 300);
    expect(s).toMatchObject({ phase: "bids", phaseEndsAt: 300 + BIDS_MS, coins: { p1: 500, p2: 420, p3: 500 } });
    expect(s.owners[LOT]).toBe("p2");
    expect(s.auction).toEqual({
      space: LOT, winnerId: "p2", price: 80,
      bids: [{ playerId: "p2", amount: 80 }, { playerId: "p1", amount: 50 }, { playerId: "p3", amount: 0 }],
    });
  });

  it("closes at 15 s with the bids that are in", () => {
    const s = auction();
    onBid(s, "p3", LOT, 10, 100);
    onTimer(s, AUCTION_MS);
    expect(s).toMatchObject({ phase: "bids", auction: { winnerId: "p3", price: 10 } });
  });

  it("refuses more than the bidder's coins, 1 to 9, a second bid, another lot and outsiders", () => {
    const s = auction();
    s.coins.p2 = 95;
    expect(onBid(s, "p2", LOT, 96, 100)).toMatchObject({ rejected: "bad_bid", quiet: true });
    expect(onBid(s, "p2", LOT, 9, 100).rejected).toBe("bad_bid");
    expect(onBid(s, "p2", LOT + 1, 20, 100).rejected).toBe("wrong_lot");
    expect(onBid(s, "nobody", LOT, 20, 100).rejected).toBe("not_seated");
    expect(s.bids).toEqual({});
    expect(onBid(s, "p2", LOT, 95, 100).rejected).toBeUndefined(); // all in
    expect(onBid(s, "p2", LOT, 0, 100).rejected).toBe("already_bid");
  });

  it("leaves the island unowned when nobody bids", () => {
    const s = auction();
    for (const id of ["p1", "p2", "p3"]) onBid(s, id, LOT, 0, 100);
    expect(s.owners[LOT]).toBeNull();
    expect(s.auction).toMatchObject({ winnerId: null, price: 0 });
    const t = auction();
    onSkip(t, 100);
    expect(t.auction).toMatchObject({ winnerId: null, price: 0 });
  });

  it("gives a tie to the first of the tied in turn order, counting from the lander", () => {
    const tie = (turn: number, ids: string[]) => {
      const s = start({ n: 4 });
      s.turn = turn;
      startAuction(s, LOT, 0);
      for (const p of s.players) onBid(s, p.id, LOT, ids.includes(p.id) ? 60 : 20, 100);
      return s.auction!.winnerId;
    };
    expect(tie(0, ["p2", "p4"])).toBe("p2");
    expect(tie(2, ["p2", "p4"])).toBe("p4");
    expect(tie(2, ["p1", "p2"])).toBe("p1");
    expect(tie(3, ["p1", "p4"])).toBe("p4"); // the lander counts first
  });
});

describe("after the bids are shown", () => {
  it("the lander goes on to build if they can, else the turn ends", () => {
    const s = auction();
    onBid(s, "p1", LOT, 50, 100);
    onBid(s, "p2", LOT, 0, 100);
    onBid(s, "p3", LOT, 0, 100);
    onTimer(s, 100 + BIDS_MS);
    expect(s).toMatchObject({ phase: "build", turn: 0, lot: null });
    const t = auction();
    onSkip(t, 100);
    onTimer(t, 100 + BIDS_MS);
    expect(t).toMatchObject({ phase: "roll", turn: 1, lot: null });
  });

  it("someone else winning doesn't give the lander a build step", () => {
    const s = auction();
    onBid(s, "p1", LOT, 0, 100);
    onBid(s, "p2", LOT, 30, 100);
    onBid(s, "p3", LOT, 0, 100);
    onTimer(s, 100 + BIDS_MS);
    expect(s).toMatchObject({ phase: "roll", turn: 1 });
  });
});

describe("offline bidders", () => {
  it("don't hold the auction up once they've been gone 4 s, and count as 0", () => {
    const s = start();
    onPresence(s, "p3", false, 0);
    startAuction(s, LOT, 10_000);
    onBid(s, "p1", LOT, 20, 11_000);
    onBid(s, "p2", LOT, 30, 12_000);
    expect(s).toMatchObject({ phase: "bids", auction: { winnerId: "p2" } });
    expect(s.auction!.bids).toContainEqual({ playerId: "p3", amount: 0 });
  });

  it("get 10 s to come back, so a reload doesn't lose the auction", () => {
    const s = auction();
    onBid(s, "p1", LOT, 20, 1_000);
    onBid(s, "p2", LOT, 30, 1_000);
    onPresence(s, "p3", false, 2_000);
    expect(s.phase).toBe("auction");
    expect(nextTimerAt(s)).toBe(2_000 + DROP_GRACE_MS);
    onPresence(s, "p3", true, 3_000);
    expect(nextTimerAt(s)).toBe(AUCTION_MS);
    onBid(s, "p3", LOT, 70, 4_000);
    expect(s.auction).toMatchObject({ winnerId: "p3", price: 70 });
    const gone = auction();
    onBid(gone, "p1", LOT, 20, 1_000);
    onBid(gone, "p2", LOT, 30, 1_000);
    onPresence(gone, "p3", false, 2_000);
    onTimer(gone, 12_000);
    expect(gone.auction).toMatchObject({ winnerId: "p2" });
  });

  it("keep a bid they placed before dropping", () => {
    const s = auction();
    onBid(s, "p3", LOT, 90, 1_000);
    onPresence(s, "p3", false, 2_000);
    onBid(s, "p1", LOT, 20, 3_000);
    onBid(s, "p2", LOT, 0, 3_000);
    expect(s.auction).toMatchObject({ winnerId: "p3", price: 90 });
  });

  it("a kicked bidder's bid is dropped, and the auction closes if they were the last one out", () => {
    const s = auction();
    onBid(s, "p3", LOT, 90, 1_000);
    onBid(s, "p1", LOT, 20, 1_000);
    onPresence(s, "p3", false, 2_000, "kicked");
    expect(s.phase).toBe("auction");
    onPresence(s, "p2", false, 3_000);
    onTimer(s, 13_000);
    expect(s.auction).toMatchObject({ winnerId: "p1", bids: [{ playerId: "p1", amount: 20 }, { playerId: "p2", amount: 0 }] });
  });
});

describe("a new owner", () => {
  it("starts with no lanterns", () => {
    const s = own(start(), "p2", [7]);
    onPass(s, "p1", 0); // refused: not in the offer phase
    startAuction(s, LOT, 0);
    onBid(s, "p1", LOT, 100, 1);
    onSkip(s, 2);
    expect([s.owners[LOT], s.lanterns[LOT]]).toEqual(["p1", 0]);
  });
});
