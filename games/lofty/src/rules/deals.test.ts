import { describe, expect, it } from "vitest";
import { AUCTION_MS, DEAL_MS } from "./constants";
import { onAccept, onCancel, onDecline, onOffer } from "./deals";
import { onPresence } from "./presence";
import { own, put, start } from "./testkit";
import { land, nextTimerAt, onSkip, onTimer, startAuction } from "./turn";
import type { LoftyAction, LoftyState } from "./types";

type Offer = Extract<LoftyAction, { t: "offer" }>;
const offer = (to: string, o: Partial<Offer> = {}): Offer => ({ t: "offer", to, giveSpaces: [], giveCoins: 0, getSpaces: [], getCoins: 0, ...o });
/** p1 owns Fernrest (1 lantern), p2 owns Rivet Row; p1 is rolling. */
const game = (): LoftyState => own(own(start({ n: 4 }), "p1", [1], 1), "p2", [5], 2);
const made = (s: LoftyState, from: string, o: Offer, now = 1_000) => {
  const r = onOffer(s, from, o, now);
  if (r.rejected) throw new Error(r.rejected);
  return s.deals.at(-1)!.id;
};

describe("making an offer", () => {
  it("anyone can, on anyone's turn, for 45 s", () => {
    const s = game();
    made(s, "p2", offer("p1", { giveSpaces: [5], getCoins: 200 }));
    expect(s.deals).toHaveLength(1);
    expect(s.deals[0]).toMatchObject({ from: "p2", to: "p1", expiresAt: 1_000 + DEAL_MS });
  });

  it("one open offer per player", () => {
    const s = game();
    made(s, "p1", offer("p2", { giveCoins: 10 }));
    expect(onOffer(s, "p1", offer("p3", { giveCoins: 10 }), 2_000)).toMatchObject({ rejected: "offer_open", quiet: true });
    made(s, "p2", offer("p1", { giveCoins: 10 }));
    expect(s.deals).toHaveLength(2);
  });

  it("must move something you both have", () => {
    const s = game();
    for (const [o, reason] of [
      [offer("p2"), "empty_deal"],
      [offer("p1", { giveCoins: 10 }), "bad_partner"],
      [offer("nobody", { giveCoins: 10 }), "bad_partner"],
      [offer("p2", { giveSpaces: [5] }), "cant_honour"],
      [offer("p2", { getSpaces: [1] }), "cant_honour"],
      [offer("p2", { giveSpaces: [0] }), "cant_honour"],
      [offer("p2", { giveCoins: 501 }), "cant_honour"],
      [offer("p2", { getCoins: 501 }), "cant_honour"],
    ] as const) expect(onOffer(s, "p1", o, 1_000)).toMatchObject({ rejected: reason, quiet: true });
    expect(s.deals).toEqual([]);
    expect(onOffer(s, "nobody", offer("p2", { getCoins: 1 }), 1_000).rejected).toBe("not_seated");
  });

  it("isn't possible during an auction, a pause or the podium", () => {
    for (const phase of ["auction", "paused", "podium"] as const) {
      const s = game();
      s.phase = phase;
      expect(onOffer(s, "p1", offer("p2", { giveCoins: 10 }), 1_000).rejected).toBe("wrong_phase");
    }
  });
});

describe("answering an offer", () => {
  it("accepting moves the islands with their lanterns, and the coins both ways", () => {
    const s = game();
    const id = made(s, "p1", offer("p2", { giveSpaces: [1], giveCoins: 100, getSpaces: [5], getCoins: 30 }));
    expect(onAccept(s, "p1", id, 2_000).rejected).toBe("no_offer"); // only the one asked
    expect(onAccept(s, "p3", id, 2_000).rejected).toBe("no_offer");
    onAccept(s, "p2", id, 2_000);
    expect([s.owners[1], s.lanterns[1], s.owners[5], s.lanterns[5]]).toEqual(["p2", 1, "p1", 2]);
    expect(s.coins).toMatchObject({ p1: 430, p2: 570 });
    expect(s.deals).toEqual([]);
    expect(s.dealNews).toMatchObject({ p1: { outcome: "accepted", otherId: "p2", mine: true }, p2: { outcome: "accepted", otherId: "p1", mine: false } });
    expect(s.log.at(-1)).toMatchObject({ kind: "deal" });
    expect(s.phase).toBe("roll"); // the turn goes on as it was
  });

  it("declining or cancelling drops it, without a public log line", () => {
    const s = game();
    const logged = s.log.length;
    const id = made(s, "p1", offer("p2", { giveCoins: 10 }));
    expect(onDecline(s, "p3", id).rejected).toBe("no_offer");
    onDecline(s, "p2", id);
    expect(s.deals).toEqual([]);
    expect(s.dealNews.p1).toMatchObject({ outcome: "declined", otherId: "p2", mine: true });
    made(s, "p1", offer("p2", { giveCoins: 10 }));
    onCancel(s, "p1");
    expect(s.deals).toEqual([]);
    expect(s.dealNews.p2).toMatchObject({ outcome: "cancelled", otherId: "p1", mine: false });
    expect(onCancel(s, "p1").rejected).toBe("no_offer");
    expect(s.log).toHaveLength(logged);
  });

  it("is void at acceptance if either side can't honour it any more", () => {
    const breaks: ((s: LoftyState) => void)[] = [
      (s) => { s.owners[1] = null; },
      (s) => { s.owners[5] = "p3"; },
      (s) => { s.coins.p1 = 99; },
      (s) => { s.coins.p2 = 29; },
    ];
    for (const spoil of breaks) {
      const s = game();
      const id = made(s, "p1", offer("p2", { giveSpaces: [1], giveCoins: 100, getSpaces: [5], getCoins: 30 }));
      spoil(s);
      const before = { owners: [...s.owners], coins: { ...s.coins } };
      const r = onAccept(s, "p2", id, 2_000);
      expect(r.rejected).toBe("void_offer");
      expect(r.quiet).toBeFalsy(); // the offer is gone, so everyone needs a new view
      expect({ owners: s.owners, coins: s.coins }).toEqual(before);
      expect(s.deals).toEqual([]);
      expect(s.dealNews.p1!.outcome).toBe("void");
      expect(s.dealNews.p2!.outcome).toBe("void");
    }
  });

  it("a second offer for the same island is void once the first went through", () => {
    const s = game();
    const a = made(s, "p2", offer("p1", { getSpaces: [1], giveCoins: 50 }));
    const b = made(s, "p3", offer("p1", { getSpaces: [1], giveCoins: 60 }));
    onAccept(s, "p1", b, 2_000);
    expect(s.owners[1]).toBe("p3");
    expect(onAccept(s, "p1", a, 2_000).rejected).toBe("void_offer");
  });

  it("can't be accepted during an auction, but can be declined", () => {
    const s = game();
    const id = made(s, "p1", offer("p2", { giveCoins: 10 }));
    startAuction(s, 9, 2_000);
    expect(onAccept(s, "p2", id, 2_100).rejected).toBe("wrong_phase");
    expect(s.deals).toHaveLength(1);
    expect(onDecline(s, "p2", id).rejected).toBeUndefined();
  });

  it("a deal during the build step can change what you can build", () => {
    const s = game();
    s.coins.p1 = 40;
    land(put(s, "p1", 1), 1_000);
    expect(s.phase).toBe("build");
    const id = made(s, "p2", offer("p1", { getSpaces: [1], giveCoins: 5 }));
    onAccept(s, "p1", id, 2_000);
    expect(s).toMatchObject({ phase: "build", coins: { p1: 45 } });
  });
});

describe("offers that end by themselves", () => {
  it("expire after 45 s, on their own timer", () => {
    const s = game();
    made(s, "p1", offer("p2", { giveCoins: 10 }));
    startAuction(s, 9, 1_000 + DEAL_MS - 5_000);
    expect(nextTimerAt(s)).toBe(1_000 + DEAL_MS); // sooner than the auction's end
    onTimer(s, 1_000 + DEAL_MS);
    expect(s.deals).toEqual([]);
    expect(s.dealNews.p1!.outcome).toBe("expired");
    expect(s.phase).toBe("auction");
    expect(nextTimerAt(s)).toBe(1_000 + DEAL_MS - 5_000 + AUCTION_MS);
  });

  it("are void when either player is kicked", () => {
    const s = game();
    made(s, "p1", offer("p3", { giveCoins: 10 }));
    made(s, "p3", offer("p2", { giveCoins: 10 }));
    made(s, "p2", offer("p1", { giveCoins: 10 }));
    onPresence(s, "p3", false, 2_000, "kicked");
    expect(s.deals.map((d) => d.from)).toEqual(["p2"]);
    expect(s.dealNews.p1!.outcome).toBe("void");
  });

  it("are gone on the podium", () => {
    const s = game();
    made(s, "p1", offer("p2", { giveCoins: 10 }));
    s.round = 9;
    s.turn = 3;
    land(put(s, "p4", 8), 2_000);
    expect(s).toMatchObject({ phase: "podium", deals: [] });
    onSkip(s, 3_000);
    expect(nextTimerAt(s)).toBeNull();
  });
});
