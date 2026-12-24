import { MAX_LANTERNS } from "./constants";

export type SpecialKind = "home" | "gust" | "skyport" | "market" | "eye";
export interface SpecialSpace { kind: SpecialKind; name: string }
export interface IslandSpace { kind: "island"; name: string; price: number; archipelago: number }
export type Space = SpecialSpace | IslandSpace;

export interface Archipelago { name: string; color: string; islands: readonly (readonly [name: string, price: number])[] }

export const ARCHIPELAGOS: readonly Archipelago[] = [
  { name: "Mosswick", color: "#4fb06d", islands: [["Fernrest", 60], ["Dewdrop Ledge", 70], ["Old Mossback", 80]] },
  { name: "Copperkettle", color: "#e08a3c", islands: [["Rivet Row", 90], ["Steamhouse", 100], ["The Boiler", 110]] },
  { name: "Pillowreef", color: "#f08bb4", islands: [["Featherbed", 120], ["Snoozer's Shoal", 130], ["Duvet Point", 150]] },
  { name: "Glasswater", color: "#3fb8c4", islands: [["Mirrormere", 160], ["Icicle Steps", 180], ["The Prism", 200]] },
  { name: "Emberlight", color: "#e4573d", islands: [["Lantern Hill", 220], ["Cinder Walk", 240], ["Firefly Roost", 260]] },
  { name: "Starfall", color: "#8b6cf0", islands: [["Comet's Tail", 280], ["Moonmilk Dairy", 310], ["The Observatory", 350]] },
];

/** The space before each archipelago, in ring order. */
const SPECIALS: readonly SpecialSpace[] = [
  { kind: "home", name: "Home Harbor" },
  { kind: "gust", name: "Gust" },
  { kind: "skyport", name: "Skyport" },
  { kind: "market", name: "Lantern Market" },
  { kind: "gust", name: "Gust" },
  { kind: "eye", name: "Storm Eye" },
];

/** The ring: space i is a special when i % 4 === 0, then the three islands of archipelago i / 4. */
export const BOARD: readonly Space[] = ARCHIPELAGOS.flatMap((a, k): Space[] => [
  SPECIALS[k]!,
  ...a.islands.map(([name, price]): IslandSpace => ({ kind: "island", name, price, archipelago: k })),
]);
export const SPACES = BOARD.length;
export const HOME = 0;
export const SKYPORT = 8;
export const MARKET = 12;
export const EYE = 20;

export function islandAt(space: number): IslandSpace | null {
  const s = BOARD[space];
  return s?.kind === "island" ? s : null;
}

export function archipelagoOf(space: number): number | null {
  return islandAt(space)?.archipelago ?? null;
}

/** The three spaces of an archipelago. */
export function spacesOf(archipelago: number): number[] {
  return [1, 2, 3].map((k) => archipelago * 4 + k);
}

/** To the nearest 5, halves up. */
export const round5 = (n: number): number => Math.round(n / 5) * 5;

/** By lanterns, 0 to 3. */
export const LANTERN_FACTOR: readonly number[] = [1, 2, 3.5, 5];
/** By islands owned in the archipelago, 1 to 3. */
export const SET_FACTOR: readonly number[] = [1, 1.5, 2];

/** Docking fee for an island: `owned` is how many of its archipelago the owner has (1 to 3). */
export function feeFor(price: number, lanterns: number, owned: number): number {
  return round5(price * 0.25 * LANTERN_FACTOR[Math.min(lanterns, MAX_LANTERNS)]! * SET_FACTOR[Math.min(Math.max(owned, 1), 3) - 1]!);
}

export function lanternCost(price: number): number {
  return round5(price / 2);
}

/** Islands of `space`'s archipelago that `owner` has. */
export function ownedInSet(owners: readonly (string | null)[], space: number, owner: string): number {
  const a = archipelagoOf(space);
  return a === null ? 0 : spacesOf(a).filter((i) => owners[i] === owner).length;
}

/** The fee an island charges by its owner, lanterns and set (storm and calm not counted); 0 for a special or an unowned island. */
export function nominalFee(owners: readonly (string | null)[], lanterns: readonly number[], space: number): number {
  const island = islandAt(space);
  const owner = owners[space];
  return island && owner ? feeFor(island.price, lanterns[space] ?? 0, ownedInSet(owners, space, owner)) : 0;
}

/** How far forward around the ring from one space to another: 0 to 23. */
export function stepsBetween(from: number, to: number): number {
  return (((to - from) % SPACES) + SPACES) % SPACES;
}
