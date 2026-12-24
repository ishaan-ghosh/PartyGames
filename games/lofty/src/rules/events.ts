import { Rng } from "@party/shared";
import { BOARD, HOME, SPACES, islandAt, stepsBetween } from "./board";
import { MAX_LANTERNS } from "./constants";
import { fly, posOf } from "./flight";
import { charge, gain, islandValue, islandsOf, netWorth } from "./money";
import { best, nameOf, note, seats, seatsFrom } from "./state";
import type { LoftyState } from "./types";

/** What the turn does after an event's immediate effect. */
export type Follow = { then: "land" } | { then: "storm" } | { then: "auction"; space: number } | { then: "build" };
const BUILD: Follow = { then: "build" };
const LAND: Follow = { then: "land" };

export interface EventCard {
  title: string;
  /** One short line, spoken to the player who drew it. */
  text: string;
  /** `id` drew it. Draws any randomness from the state's seed. */
  run(s: LoftyState, id: string): Follow;
}

const everyoneElse = (s: LoftyState, id: string) => seatsFrom(s, id).filter((p) => p.id !== id);
const allIslands = BOARD.flatMap((x, i) => (x.kind === "island" ? [i] : []));

export function moveStorm(s: LoftyState, space: number, text: string): void {
  s.storm = space;
  note(s, "storm", text, { space });
}

export const EVENTS: Record<string, EventCard> = {
  tailwind: {
    title: "Cheeky tailwind",
    text: "Something pushes from behind. Shoot 3 spaces ahead.",
    run(s, id) {
      fly(s, id, 3);
      return LAND;
    },
  },
  headwind: {
    title: "Rude headwind",
    text: "Your hat blows off. Go back 2 spaces to fetch it.",
    run(s, id) {
      fly(s, id, -2);
      return LAND;
    },
  },
  kettle: {
    title: "The kettle's on",
    text: "You left it boiling. Race straight back to Home Harbor.",
    run(s, id) {
      fly(s, id, stepsBetween(posOf(s, id), HOME));
      return LAND;
    },
  },
  birthday: {
    title: "Ship's birthday",
    text: "Your airship turns one. Everyone chips in 15 for cake.",
    run(s, id) {
      for (const p of everyoneElse(s, id)) charge(s, p.id, id, 15);
      return BUILD;
    },
  },
  lunch: {
    title: "Big spender",
    text: "Whoever has the most coins buys everyone else a 10-coin lunch.",
    run(s, id) {
      const host = best(seatsFrom(s, id), (p) => s.coins[p.id]!)!;
      for (const p of everyoneElse(s, host.id)) charge(s, host.id, p.id, 10);
      note(s, "event", `${nameOf(s, host.id)} picks up the bill`, { who: host.id });
      return BUILD;
    },
  },
  stowaway: {
    title: "Glowing stowaway",
    text: "A free lantern hops onto your cheapest island. No room? Take 40.",
    run(s, id) {
      const spot = best(islandsOf(s, id).filter((i) => s.lanterns[i]! < MAX_LANTERNS), (i) => -islandAt(i)!.price);
      if (spot === undefined) gain(s, id, 40);
      else {
        s.lanterns[spot]! += 1;
        note(s, "build", `A free lantern lights up ${islandAt(spot)!.name}`, { who: id, space: spot });
      }
      return BUILD;
    },
  },
  crosswind: {
    title: "Crosswinds",
    text: "Spin, spin, spin. Swap places with the poorest other captain.",
    run(s, id) {
      const other = best(everyoneElse(s, id), (p) => -netWorth(s, p.id));
      if (!other) return BUILD;
      // Each drifts the short way round to the other's space, without passing anything on the way.
      const gap = stepsBetween(posOf(s, id), posOf(s, other.id));
      const drift = gap > SPACES / 2 ? gap - SPACES : gap;
      s.travel[id]! += drift;
      s.travel[other.id]! -= drift;
      note(s, "move", `${nameOf(s, id)} and ${other.name} swap places`, { who: id });
      return BUILD;
    },
  },
  nose: {
    title: "A nose for money",
    text: "The storm sniffs out the most valuable island and parks on it.",
    run(s) {
      const owned = allIslands.filter((i) => s.owners[i] !== null);
      const target = best(owned.length > 0 ? owned : allIslands, (i) => islandValue(s, i))!;
      if (target !== s.storm) moveStorm(s, target, `The storm jumps to ${islandAt(target)!.name}`);
      return BUILD;
    },
  },
  doldrums: {
    title: "Honesty box",
    text: "The fee collectors are napping. Nobody pays until your next turn.",
    run(s, id) {
      s.calm = id;
      return BUILD;
    },
  },
  umbrellas: {
    title: "Finders keepers",
    text: "You fish a crate of umbrellas out of a cloud and sell it for 60.",
    run(s, id) {
      gain(s, id, 60);
      return BUILD;
    },
  },
  goose: {
    title: "Goose incident",
    text: "A goose takes a shine to your propeller. Repairs cost 40.",
    run(s, id) {
      charge(s, id, null, 40);
      return BUILD;
    },
  },
  festival: {
    title: "Night of lights",
    text: "Crowds come to see the glow. Everyone gets 20 per lantern they own.",
    run(s) {
      for (const p of seats(s)) gain(s, p.id, 20 * islandsOf(s, p.id).reduce((n, i) => n + s.lanterns[i]!, 0));
      return BUILD;
    },
  },
  whales: {
    title: "Cloud whales!",
    text: "A whole pod drifts by. Everyone sells their photos for 25.",
    run(s) {
      for (const p of seats(s)) gain(s, p.id, 25);
      return BUILD;
    },
  },
  albatross: {
    title: "Friendly albatross",
    text: "It knows a shortcut. Your next move can go to any space.",
    run(s, id) {
      if (!s.freeFlight.includes(id)) s.freeFlight.push(id);
      return BUILD;
    },
  },
  underdog: {
    title: "Sky's favorite",
    text: "The sky loves an underdog. The captain in last place gets 80.",
    run(s, id) {
      const last = best(seatsFrom(s, id), (p) => -netWorth(s, p.id))!;
      gain(s, last.id, 80);
      note(s, "event", `${last.name} gets a lucky 80`, { who: last.id });
      return BUILD;
    },
  },
  lasso: {
    title: "Storm wrangler",
    text: "You get a rope around the storm. Drop it wherever you like.",
    run: () => ({ then: "storm" }),
  },
  moths: {
    title: "Hungry moths",
    text: "They go for the brightest island and eat one of its lanterns.",
    run(s) {
      const lit = allIslands.filter((i) => s.lanterns[i]! > 0);
      const target = best(lit, (i) => s.lanterns[i]! * 10_000 + islandAt(i)!.price);
      if (target !== undefined) {
        s.lanterns[target]! -= 1;
        note(s, "event", `Moths eat a lantern on ${islandAt(target)!.name}`, { space: target });
      }
      return BUILD;
    },
  },
  forsale: {
    title: "Island up for grabs",
    text: "A random free island goes to auction right now. None left? Take 50.",
    run(s, id) {
      const free = allIslands.filter((i) => s.owners[i] === null);
      if (free.length === 0) {
        gain(s, id, 50);
        return BUILD;
      }
      const rng = new Rng(s.seed);
      const space = rng.pick(free);
      s.seed = rng.seed;
      return { then: "auction", space };
    },
  },
};
export const EVENT_KEYS: readonly string[] = Object.keys(EVENTS);

export function shuffledDeck(rng: Rng): string[] {
  return rng.sample(EVENT_KEYS, EVENT_KEYS.length);
}

/** Draws the next event for a player (reshuffling an empty deck), tells everyone, and applies it. */
export function drawEvent(s: LoftyState, id: string): Follow {
  if (s.deck.length === 0) {
    const rng = new Rng(s.seed);
    s.deck = shuffledDeck(rng);
    s.seed = rng.seed;
  }
  const card = EVENTS[s.deck.pop()!]!;
  s.lastEvent = { id: s.nextId++, playerId: id, title: card.title, text: card.text };
  note(s, "event", `${nameOf(s, id)} draws "${card.title}"`, { who: id });
  return card.run(s, id);
}
