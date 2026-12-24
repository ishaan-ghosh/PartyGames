import { Rng } from "@party/shared";
import { describe, expect, it } from "vitest";
import { BOARD, SPACES } from "./board";
import { LOG_SIZE, MAX_LANTERNS, PACES, ROUND_CHOICES } from "./constants";
import { lofty } from "./index";
import { TV, as, players } from "./testkit";
import type { LoftyAction, LoftyState, LoftyView } from "./types";

const GAMES = 200;
/** Far more steps than any 14-round game needs. */
const MAX_STEPS = 6_000;

/** Something this player could legally send, judging only by their own view, or null. */
function anyAction(v: LoftyView, id: string, rng: Rng): LoftyAction | null {
  const you = v.you!;
  const me = v.players.find((p) => p.id === id)!;
  const mine = v.spaces.flatMap((x, i) => (x.owner === id ? [i] : []));
  if (v.phase === "auction") {
    if (you.bid !== null) return null;
    const amount = rng.int(3) === 0 || me.coins < 10 ? 0 : 10 + rng.int(me.coins - 9);
    return { t: "bid", lot: v.lot!, amount };
  }
  if (you.incoming.length > 0 && rng.int(3) > 0) return { t: rng.int(2) ? "accept" : "decline", id: rng.pick(you.incoming).id };
  if (you.offer && rng.int(8) === 0) return { t: "cancel" };
  if (!you.offer && rng.int(6) === 0 && v.phase !== "podium" && v.phase !== "paused") {
    const to = rng.pick(v.players.filter((p) => p.id !== id && !p.kicked));
    const theirs = v.spaces.flatMap((x, i) => (x.owner === to.id ? [i] : []));
    const some = (xs: number[]) => rng.sample(xs, rng.int(Math.min(3, xs.length + 1)));
    const deal = { giveSpaces: some(mine), giveCoins: rng.int(Math.floor(me.coins / 2) + 1), getSpaces: some(theirs), getCoins: rng.int(Math.floor(to.coins / 2) + 1) };
    if (deal.giveSpaces.length + deal.getSpaces.length + deal.giveCoins + deal.getCoins > 0) return { t: "offer", to: to.id, ...deal };
  }
  if (v.turnId !== id) return null;
  switch (v.phase) {
    case "roll":
      return { t: "roll" };
    case "move":
      return { t: "move", to: v.anywhere ? (me.pos + 1 + rng.int(SPACES - 1)) % SPACES : rng.pick(v.options).to };
    case "storm":
      return { t: "storm", space: rng.int(SPACES) };
    case "offer":
      return me.coins >= (BOARD[v.lot!] as { price: number }).price && rng.int(4) > 0 ? { t: "buy" } : { t: "pass" };
    case "build":
      return you.builds.length > 0 && rng.int(4) > 0 ? { t: "build", space: rng.pick(you.builds).space } : { t: "done" };
    default:
      return null;
  }
}

function check(s: LoftyState, label: string): void {
  const bad: string[] = [];
  for (const p of s.players) if (!Number.isInteger(s.coins[p.id]) || s.coins[p.id]! < 0) bad.push(`${p.id} has ${s.coins[p.id]} coins`);
  s.owners.forEach((owner, i) => {
    if (owner !== null && (BOARD[i]!.kind !== "island" || !(owner in s.coins) || s.kicked.includes(owner))) bad.push(`space ${i} is owned by ${owner}`);
    const n = s.lanterns[i]!;
    if (!Number.isInteger(n) || n < 0 || n > MAX_LANTERNS || (n > 0 && owner === null)) bad.push(`space ${i} has ${n} lanterns`);
  });
  if (s.owners.length !== SPACES || s.lanterns.length !== SPACES) bad.push("the board changed size");
  if (!Number.isInteger(s.storm) || s.storm < 0 || s.storm >= SPACES) bad.push(`storm at ${s.storm}`);
  if (s.log.length > LOG_SIZE) bad.push("log too long");
  if (new Set(s.deals.map((d) => d.from)).size !== s.deals.length) bad.push("two open offers from one player");
  if (bad.length > 0) throw new Error(`${label}: ${bad.join("; ")}`);
}

function play(seed: number, seen = new Set<string>()): { state: LoftyState; refused: string[] } {
  const rng = new Rng(seed * 7919);
  const n = 2 + rng.int(5);
  const ids = players(n).map((p) => p.id);
  const settings = { rounds: rng.pick(ROUND_CHOICES), pace: rng.pick(PACES) };
  let now = 1_000;
  let s = lofty.setup(players(n), settings, seed, now);
  const refused: string[] = [];
  const flaky = rng.int(3) === 0; // a third of the games have drops, kicks and skips
  for (let step = 0; !lofty.isOver(s); step++) {
    if (step > MAX_STEPS) throw new Error(`game ${seed} never ended (round ${s.round + 1}/${s.settings.rounds}, ${s.phase})`);
    const at = lofty.nextTimerAt(s);
    const dice = rng.int(100);
    if (flaky && dice < 4) {
      s = lofty.onPresence(s, rng.pick(ids), rng.int(3) > 0, now);
    } else if (flaky && dice === 4 && rng.int(40) === 0) {
      s = lofty.onPresence(s, rng.pick(ids), false, now, "kicked");
    } else if (flaky && dice === 5) {
      s = lofty.onSkip(s, now);
    } else if (at !== null && dice < 14) {
      now = Math.max(now, at);
      s = lofty.onTimer(s, now);
    } else {
      const id = rng.int(2) && !s.kicked.includes(s.players[s.turn]!.id) ? s.players[s.turn]!.id : rng.pick(ids);
      const action = s.kicked.includes(id) || !s.connected[id] ? null : anyAction(lofty.view(s, as(id)) as LoftyView, id, rng);
      if (action) {
        now += rng.int(700);
        if (!lofty.parseAction(JSON.parse(JSON.stringify(action)))) throw new Error(`game ${seed}: unparseable ${JSON.stringify(action)}`);
        const due = lofty.nextTimerAt(s);
        const r = lofty.onAction(s, id, action, now);
        s = r.state;
        // Acting on a fresh view is always legal, unless a timer ran out first or a deal went stale.
        if (r.rejected && r.rejected !== "void_offer" && !(due !== null && due <= now)) refused.push(`${action.t}: ${r.rejected}`);
      } else if (at !== null && rng.int(6) === 0) {
        now = Math.max(now, at);
        s = lofty.onTimer(s, now);
      } else if (at === null) {
        for (const p of ids) s = lofty.onPresence(s, p, true, now); // paused: everyone comes back
      }
    }
    check(s, `game ${seed}, step ${step}`);
    seen.add(s.phase);
    for (const e of s.log) seen.add(e.kind);
  }
  return { state: s, refused };
}

describe("200 random games", () => {
  it("always end, never go into debt, and never give an island two owners", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= GAMES; seed++) {
      const { state, refused } = play(seed, seen);
      expect(refused).toEqual([]);
      const results = lofty.results(state);
      expect(results).toHaveLength(state.players.length - state.kicked.length);
      expect(results.map((r) => r.score)).toEqual([...results.map((r) => r.score)].sort((a, b) => b - a));
      expect(lofty.view(state, TV)).toMatchObject({ phase: "over", turnId: "" });
    }
    // The games really went everywhere: every kind of happening and every phase came up.
    for (const x of [
      "move", "home", "buy", "auction", "unsold", "fee", "nofee", "storm", "event", "build", "deal", "sale", "lifeline", "round", "end",
      "roll", "offer", "bids", "paused", "podium",
    ]) expect(seen).toContain(x);
  }, 30_000);

  it("are the same game for the same seed", () => {
    expect(play(5).state).toEqual(play(5).state);
  });
});
