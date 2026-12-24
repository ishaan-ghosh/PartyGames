import { LIBRARY_LIMITS, type Deck } from "@party/shared";
import { describe, expect, it } from "vitest";
import { DeckStore, deckKey, INDEX_KEY, STORE_ERRORS, type LibraryStorage } from "./store";

/** In-memory LibraryStorage that records every operation, so tests can check write order. */
class MemoryStorage implements LibraryStorage {
  data = new Map<string, unknown>();
  ops: string[] = [];
  puts: string[][] = [];
  failDelete = false;

  async get<T>(key: string): Promise<T | undefined> {
    this.ops.push(`get ${key}`);
    return structuredClone(this.data.get(key)) as T | undefined;
  }
  async getMany<T>(keys: string[]): Promise<Map<string, T>> {
    this.ops.push(`getMany ${keys.join(",")}`);
    const out = new Map<string, T>();
    for (const k of keys) if (this.data.has(k)) out.set(k, structuredClone(this.data.get(k)) as T);
    return out;
  }
  async put(entries: Record<string, unknown>): Promise<void> {
    this.ops.push(`put ${Object.keys(entries).join(",")}`);
    this.puts.push(Object.keys(entries));
    for (const [k, v] of Object.entries(entries)) this.data.set(k, structuredClone(v));
  }
  async delete(key: string): Promise<void> {
    this.ops.push(`delete ${key}`);
    if (this.failDelete) throw new Error("simulated crash");
    this.data.delete(key);
  }
}

function setup() {
  const storage = new MemoryStorage();
  let n = 0;
  const store = new DeckStore(storage, () => `id${++n}`);
  return { storage, store };
}

function deck(name: string, over: Partial<Deck> = {}): Deck {
  return { name, spice: "mild", prompts: ["Prompt 1 ___."], answers: ["Answer 1."], ...over };
}
const answers = (n: number, tag = "") => Array.from({ length: n }, (_, i) => `Answer ${tag}${i + 1}.`);

const CARD_CAP = LIBRARY_LIMITS.cards;
const BYTE_CAP = LIBRARY_LIMITS.cardBytes;

async function mustCreate(store: DeckStore, d: Deck, now = 1): Promise<string> {
  const r = await store.create(d, now);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

describe("DeckStore create, get and list", () => {
  it("stores a deck and lists it without card text", async () => {
    const { store } = setup();
    const id = await mustCreate(store, deck("Placeholder Deck", { spice: "spicy", prompts: ["P1 ___.", "P2 ___."], answers: ["A1.", "A2.", "A3."] }), 1234);
    expect(await store.list()).toEqual([{ id, name: "Placeholder Deck", spice: "spicy", promptCount: 2, answerCount: 3, updatedAt: 1234 }]);
    expect(await store.get(id)).toEqual({
      ok: true,
      deck: { id, name: "Placeholder Deck", spice: "spicy", prompts: ["P1 ___.", "P2 ___."], answers: ["A1.", "A2.", "A3."], updatedAt: 1234 },
    });
  });

  it("lists, loads back and drops a deck's credit", async () => {
    const { store } = setup();
    const id = await mustCreate(store, deck("Placeholder Deck", { credit: "Placeholder Author" }));
    expect((await store.list())[0]).toMatchObject({ credit: "Placeholder Author" });
    expect(await store.get(id)).toMatchObject({ deck: { credit: "Placeholder Author" } });
    await store.replace(id, deck("Placeholder Deck"), 1);
    expect((await store.list())[0]).not.toHaveProperty("credit");
  });

  it("lists decks sorted by name, ignoring case", async () => {
    const { store } = setup();
    for (const name of ["banana", "Cherry", "Apple", "apple pie"]) await mustCreate(store, deck(name));
    expect((await store.list()).map((d) => d.name)).toEqual(["Apple", "apple pie", "banana", "Cherry"]);
  });

  it("writes the deck and the index in one multi-entry put", async () => {
    const { storage, store } = setup();
    const id = await mustCreate(store, deck("Placeholder Deck"));
    expect(storage.puts).toHaveLength(1);
    expect([...(storage.puts[0] ?? [])].sort()).toEqual([deckKey(id), INDEX_KEY].sort());
  });

  it("answers 404 for an unknown id, and for a record the index no longer lists", async () => {
    const { storage, store } = setup();
    expect(await store.get("nope")).toEqual({ ok: false, status: 404, error: "That deck doesn't exist." });
    storage.data.set(deckKey("orphan"), { id: "orphan", name: "Orphan", spice: "mild", prompts: [], answers: ["A."], updatedAt: 1 });
    expect(await store.get("orphan")).toMatchObject({ ok: false, status: 404 });
    expect(await store.has("orphan")).toBe(false);
  });
});

describe("DeckStore names", () => {
  it("refuses a duplicate name ignoring case, with the exact text, and writes nothing", async () => {
    const { storage, store } = setup();
    await mustCreate(store, deck("Placeholder Deck"));
    const before = storage.puts.length;
    expect(await store.create(deck("placeholder DECK"), 2)).toEqual({
      ok: false,
      status: 409,
      error: 'A deck called "placeholder DECK" already exists.',
    });
    expect(storage.puts.length).toBe(before);
    expect(await store.list()).toHaveLength(1);
  });
});

describe("DeckStore library caps", () => {
  it("allows exactly 100 decks and refuses the 101st until one is removed", async () => {
    const { store } = setup();
    const ids: string[] = [];
    for (let i = 1; i <= LIBRARY_LIMITS.decks; i++) ids.push(await mustCreate(store, deck(`Placeholder ${i}`)));
    expect(await store.list()).toHaveLength(100);
    expect(await store.create(deck("Placeholder 101"), 2)).toEqual({ ok: false, status: 409, error: "The library is full: at most 100 decks." });
    expect(await store.remove(ids[0] ?? "")).toEqual({ ok: true });
    expect((await store.create(deck("Placeholder 101"), 3)).ok).toBe(true);
  });

  it("allows exactly 30,000 cards in all and refuses one more, counting prompts and answers", async () => {
    const { store } = setup();
    const a = await mustCreate(store, deck("A", { prompts: [], answers: answers(CARD_CAP - 1) }));
    const b = await store.create(deck("B", { prompts: ["Prompt 1 ___."], answers: [] }), 2);
    expect(b.ok).toBe(true);
    expect(await store.create(deck("C", { prompts: [], answers: ["Answer 1."] }), 3)).toEqual({
      ok: false,
      status: 409,
      error: "The library is full: at most 30,000 cards in all.",
    });
    // A replace leaves out its own old size: same size passes, one card over does not.
    expect((await store.replace(a, deck("A", { prompts: [], answers: answers(CARD_CAP - 1, "new ") }), 4)).ok).toBe(true);
    expect(await store.replace(a, deck("A", { prompts: [], answers: answers(CARD_CAP) }), 5)).toMatchObject({ ok: false, status: 409 });
    expect((await store.replace(a, deck("A", { prompts: [], answers: answers(5) }), 6)).ok).toBe(true);
  });

  it("counts UTF-8 bytes of card text: exactly 6 MB fits, one byte over is refused", async () => {
    const { store } = setup();
    const a = await mustCreate(store, deck("A", { prompts: [], answers: ["a".repeat(BYTE_CAP - 1)] }));
    // "é" is 2 bytes: it needs 2 more, only 1 is left.
    expect(await store.create(deck("B", { prompts: [], answers: ["é"] }), 2)).toEqual({
      ok: false,
      status: 409,
      error: "The library is full: at most 6 MB of card text in all.",
    });
    expect((await store.create(deck("B", { prompts: [], answers: ["a"] }), 3)).ok).toBe(true);
    expect(await store.create(deck("C", { prompts: [], answers: ["a"] }), 4)).toMatchObject({ ok: false, status: 409 });
    // The old size of the deck being replaced does not count against the new one.
    expect((await store.replace(a, deck("A", { prompts: [], answers: ["a".repeat(BYTE_CAP - 1)] }), 5)).ok).toBe(true);
    expect(await store.replace(a, deck("A", { prompts: [], answers: ["a".repeat(BYTE_CAP)] }), 6)).toMatchObject({ ok: false, status: 409 });
  });

  it("counts prompt bytes as well as answer bytes", async () => {
    const { store } = setup();
    await mustCreate(store, deck("A", { prompts: [], answers: ["a".repeat(BYTE_CAP - 3)] }));
    expect(await store.create(deck("B", { prompts: ["é"], answers: ["é"] }), 2)).toMatchObject({ ok: false, status: 409 });
    expect((await store.create(deck("B", { prompts: ["é"], answers: ["a"] }), 3)).ok).toBe(true);
  });
});

describe("DeckStore replace", () => {
  it("keeps the id and position, and updates the counts and updatedAt", async () => {
    const { store } = setup();
    const first = await mustCreate(store, deck("Zed"), 10);
    const second = await mustCreate(store, deck("Apple"), 11);
    expect(await store.replace(first, deck("Zed", { spice: "wild", prompts: [], answers: ["A1.", "A2."] }), 99)).toEqual({ ok: true, id: first });
    const list = await store.list();
    expect(list.find((d) => d.id === first)).toEqual({ id: first, name: "Zed", spice: "wild", promptCount: 0, answerCount: 2, updatedAt: 99 });
    expect(list.find((d) => d.id === second)?.updatedAt).toBe(11);
    expect((await store.load({ decks: "all" })).decks.map((d) => d.id)).toEqual([first, second]);
  });

  it("lets a deck keep or re-case its own name, but not take another deck's", async () => {
    const { store } = setup();
    const a = await mustCreate(store, deck("Placeholder A"));
    await mustCreate(store, deck("Placeholder B"));
    expect((await store.replace(a, deck("Placeholder A"), 2)).ok).toBe(true);
    expect((await store.replace(a, deck("PLACEHOLDER A"), 3)).ok).toBe(true);
    expect(await store.replace(a, deck("placeholder b"), 4)).toEqual({
      ok: false,
      status: 409,
      error: 'A deck called "placeholder b" already exists.',
    });
  });

  it("answers 404 for an unknown id", async () => {
    const { store } = setup();
    expect(await store.replace("nope", deck("X"), 1)).toEqual({ ok: false, status: 404, error: "That deck doesn't exist." });
  });
});

describe("DeckStore remove", () => {
  it("updates the index first and deletes the record second", async () => {
    const { storage, store } = setup();
    const id = await mustCreate(store, deck("Placeholder Deck"));
    storage.ops.length = 0;
    expect(await store.remove(id)).toEqual({ ok: true });
    const writes = storage.ops.filter((o) => o.startsWith("put") || o.startsWith("delete"));
    expect(writes).toEqual([`put ${INDEX_KEY}`, `delete ${deckKey(id)}`]);
    expect(storage.data.has(deckKey(id))).toBe(false);
    expect(await store.list()).toEqual([]);
  });

  it("leaves only an orphan record if it crashes between the two writes", async () => {
    const { storage, store } = setup();
    const id = await mustCreate(store, deck("Placeholder Deck"));
    storage.failDelete = true;
    await expect(store.remove(id)).rejects.toThrow("simulated crash");
    // The deck is already gone as far as the library is concerned.
    expect(await store.list()).toEqual([]);
    expect(await store.get(id)).toMatchObject({ ok: false, status: 404 });
    expect((await store.load({ decks: "all" })).decks).toEqual([]);
    expect(storage.data.has(deckKey(id))).toBe(true);
    // Its name can be used again.
    expect((await store.create(deck("Placeholder Deck"), 2)).ok).toBe(true);
  });

  it("answers 404 for an unknown id and writes nothing", async () => {
    const { storage, store } = setup();
    expect(await store.remove("nope")).toEqual({ ok: false, status: 404, error: "That deck doesn't exist." });
    expect(storage.puts).toEqual([]);
  });
});

describe("DeckStore load", () => {
  async function three() {
    const { store } = setup();
    const zed = await mustCreate(store, deck("Zed", { prompts: ["Zed prompt ___."], answers: ["Zed answer."] }));
    const apple = await mustCreate(store, deck("Apple", { spice: "wild", prompts: [], answers: ["Apple answer."] }));
    const mid = await mustCreate(store, deck("Mid"));
    return { store, zed, apple, mid };
  }

  it('returns every deck in library (creation) order for "all", with no extra fields', async () => {
    const { store, zed, apple, mid } = await three();
    const { decks } = await store.load({ decks: "all" });
    expect(decks.map((d) => d.id)).toEqual([zed, apple, mid]);
    expect(decks[1]).toEqual({ id: apple, name: "Apple", spice: "wild", prompts: [], answers: ["Apple answer."] });
  });

  it('returns no decks for "all" on an empty library', async () => {
    const { store } = setup();
    expect(await store.load({ decks: "all" })).toEqual({ decks: [] });
  });

  it("returns a list in request order, drops missing ids and duplicate ids", async () => {
    const { store, zed, apple, mid } = await three();
    const { decks } = await store.load({ decks: [mid, "gone", zed, mid, apple, zed] });
    expect(decks.map((d) => d.id)).toEqual([mid, zed, apple]);
  });

  it("returns no decks when none of the listed ids exist, or the list is empty", async () => {
    const { store } = await three();
    expect(await store.load({ decks: ["gone", "also-gone"] })).toEqual({ decks: [] });
    expect(await store.load({ decks: [] })).toEqual({ decks: [] });
  });

  it("skips a deleted deck", async () => {
    const { store, zed, apple } = await three();
    await store.remove(zed);
    expect((await store.load({ decks: [zed, apple] })).decks.map((d) => d.id)).toEqual([apple]);
  });
});

describe("STORE_ERRORS", () => {
  it("has the exact texts from the plan's Contracts", () => {
    expect(STORE_ERRORS.notFound).toBe("That deck doesn't exist.");
    expect(STORE_ERRORS.duplicate("X")).toBe('A deck called "X" already exists.');
    expect(STORE_ERRORS.decks).toBe("The library is full: at most 100 decks.");
    expect(STORE_ERRORS.cards).toBe("The library is full: at most 30,000 cards in all.");
    expect(STORE_ERRORS.bytes).toBe("The library is full: at most 6 MB of card text in all.");
  });
});
