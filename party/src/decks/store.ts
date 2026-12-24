import { LIBRARY_LIMITS, utf8Bytes } from "@party/shared";
import type { ContentDeck, ContentRequest, Deck, DeckSummary, GameContent } from "@party/shared";

/**
 * The slice of Durable Object storage the library uses. `DeckLibrary` adapts `ctx.storage` to it;
 * tests use an in-memory fake. Keeping it small keeps this file free of `cloudflare:*` imports.
 */
export interface LibraryStorage {
  get<T>(key: string): Promise<T | undefined>;
  /** Durable Object storage allows at most 128 keys per call; DeckStore chunks. */
  getMany<T>(keys: string[]): Promise<Map<string, T>>;
  /** Writes every entry in one atomic call. */
  put(entries: Record<string, unknown>): Promise<void>;
  delete(key: string): Promise<void>;
}

export const INDEX_KEY = "index";
export const deckKey = (id: string): string => `deck:${id}`;
const MAX_KEYS_PER_GET = 128;

/** One deck as stored under `deck:<id>`. */
export interface StoredDeck extends Deck {
  id: string;
  updatedAt: number;
}

/** What the index keeps per deck: the public summary plus the numbers the library caps need. */
interface IndexEntry extends DeckSummary {
  /** Prompts + answers. */
  cards: number;
  /** UTF-8 bytes of all card text. */
  bytes: number;
}

export const STORE_ERRORS = {
  notFound: "That deck doesn't exist.",
  duplicate: (name: string): string => `A deck called "${name}" already exists.`,
  decks: "The library is full: at most 100 decks.",
  cards: "The library is full: at most 30,000 cards in all.",
  bytes: "The library is full: at most 6 MB of card text in all.",
} as const;

export type StoreFailure = { ok: false; status: 404 | 409; error: string };
export type SaveResult = { ok: true; id: string } | StoreFailure;
export type RemoveResult = { ok: true } | StoreFailure;
export type GetResult = { ok: true; deck: StoredDeck } | StoreFailure;

const NOT_FOUND: StoreFailure = { ok: false, status: 404, error: STORE_ERRORS.notFound };

function entryFor(id: string, deck: Deck, now: number): IndexEntry {
  return {
    id,
    name: deck.name,
    spice: deck.spice,
    ...(deck.credit !== undefined && { credit: deck.credit }),
    promptCount: deck.prompts.length,
    answerCount: deck.answers.length,
    updatedAt: now,
    cards: deck.prompts.length + deck.answers.length,
    bytes: [...deck.prompts, ...deck.answers].reduce((sum, card) => sum + utf8Bytes(card), 0),
  };
}

/**
 * Names and caps for a deck about to be saved. `selfId` is the deck being replaced (null on create):
 * its old size and name are left out, so a replace is judged as if the old version were already gone.
 */
function refusal(index: IndexEntry[], entry: IndexEntry, selfId: string | null): StoreFailure | null {
  const others = index.filter((e) => e.id !== selfId);
  const name = entry.name.toLowerCase();
  if (others.some((e) => e.name.toLowerCase() === name)) {
    return { ok: false, status: 409, error: STORE_ERRORS.duplicate(entry.name) };
  }
  if (others.length >= LIBRARY_LIMITS.decks) return { ok: false, status: 409, error: STORE_ERRORS.decks };
  if (others.reduce((sum, e) => sum + e.cards, 0) + entry.cards > LIBRARY_LIMITS.cards) {
    return { ok: false, status: 409, error: STORE_ERRORS.cards };
  }
  if (others.reduce((sum, e) => sum + e.bytes, 0) + entry.bytes > LIBRARY_LIMITS.cardBytes) {
    return { ok: false, status: 409, error: STORE_ERRORS.bytes };
  }
  return null;
}

/**
 * The deck library over key-value storage: a small `index` of metadata plus one `deck:<id>` record per
 * deck (spec §3).
 *
 * Concurrency: create, replace and remove read the index, decide, then write it. Between that read and
 * that write there must be no `await` on anything but storage. The Durable Object's input gate holds
 * other requests off while storage calls are in flight, and that is the only thing serialising two
 * concurrent saves; an `await` on a fetch, a timer or a digest in between would let a second request
 * read the same old index and overwrite this one's change.
 */
export class DeckStore {
  constructor(
    private readonly storage: LibraryStorage,
    private readonly newId: () => string,
  ) {}

  private async index(): Promise<IndexEntry[]> {
    return (await this.storage.get<IndexEntry[]>(INDEX_KEY)) ?? [];
  }

  /** Every deck's summary (no card text), sorted by name, ignoring case. */
  async list(): Promise<DeckSummary[]> {
    const index = await this.index();
    return index
      .map(({ id, name, spice, credit, promptCount, answerCount, updatedAt }) => ({ id, name, spice, ...(credit !== undefined && { credit }), promptCount, answerCount, updatedAt }))
      .sort((a, b) => {
        const x = a.name.toLowerCase();
        const y = b.name.toLowerCase();
        return x < y ? -1 : x > y ? 1 : 0;
      });
  }

  async has(id: string): Promise<boolean> {
    return (await this.index()).some((e) => e.id === id);
  }

  async get(id: string): Promise<GetResult> {
    if (!(await this.has(id))) return NOT_FOUND;
    const deck = await this.storage.get<StoredDeck>(deckKey(id));
    return deck ? { ok: true, deck } : NOT_FOUND;
  }

  async create(deck: Deck, now: number): Promise<SaveResult> {
    const index = await this.index();
    const id = this.newId();
    const entry = entryFor(id, deck, now);
    const refused = refusal(index, entry, null);
    if (refused) return refused;
    const stored: StoredDeck = { id, ...deck, updatedAt: now };
    await this.storage.put({ [INDEX_KEY]: [...index, entry], [deckKey(id)]: stored });
    return { ok: true, id };
  }

  /** Keeps the id and the deck's place in the index. */
  async replace(id: string, deck: Deck, now: number): Promise<SaveResult> {
    const index = await this.index();
    if (!index.some((e) => e.id === id)) return NOT_FOUND;
    const entry = entryFor(id, deck, now);
    const refused = refusal(index, entry, id);
    if (refused) return refused;
    const stored: StoredDeck = { id, ...deck, updatedAt: now };
    await this.storage.put({ [INDEX_KEY]: index.map((e) => (e.id === id ? entry : e)), [deckKey(id)]: stored });
    return { ok: true, id };
  }

  /**
   * Index first, record second: a crash between the two leaves an orphan record that nothing lists or
   * loads, never an index entry pointing at nothing.
   */
  async remove(id: string): Promise<RemoveResult> {
    const index = await this.index();
    if (!index.some((e) => e.id === id)) return NOT_FOUND;
    await this.storage.put({ [INDEX_KEY]: index.filter((e) => e.id !== id) });
    await this.storage.delete(deckKey(id));
    return { ok: true };
  }

  /**
   * The requested decks that still exist: index order for "all", request order for a list (duplicate
   * and unknown ids dropped).
   */
  async load(req: ContentRequest): Promise<GameContent> {
    const index = await this.index();
    const known = new Set(index.map((e) => e.id));
    const ids = req.decks === "all" ? index.map((e) => e.id) : [...new Set(req.decks)].filter((id) => known.has(id));
    const records = new Map<string, StoredDeck>();
    for (let i = 0; i < ids.length; i += MAX_KEYS_PER_GET) {
      const got = await this.storage.getMany<StoredDeck>(ids.slice(i, i + MAX_KEYS_PER_GET).map(deckKey));
      for (const record of got.values()) records.set(record.id, record);
    }
    const decks: ContentDeck[] = [];
    for (const id of ids) {
      const r = records.get(id);
      if (r) decks.push({ id: r.id, name: r.name, spice: r.spice, prompts: r.prompts, answers: r.answers });
    }
    return { decks };
  }
}
