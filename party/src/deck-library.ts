import { DECK_LIMITS, formatDeck, parseDeck, validDeck } from "@party/shared";
import type { ContentRequest, DeckApiError, DeckSaved, GameContent } from "@party/shared";
import { DurableObject } from "cloudflare:workers";
import { authorize, FailureLog } from "./decks/auth";
import { json, methodNotAllowed, noContent, readCapped, textFile } from "./decks/http";
import { DeckStore, type LibraryStorage } from "./decks/store";
import type { Env } from "./env";
import { deckRoute } from "./routes";

/** The deck library's one instance. */
export const LIBRARY_NAME = "main";

/** `DeckStore` over a Durable Object's storage. */
function libraryStorage(storage: DurableObjectStorage): LibraryStorage {
  return {
    get: <T>(key: string) => storage.get<T>(key),
    getMany: <T>(keys: string[]) => storage.get<T>(keys),
    put: (entries) => storage.put(entries),
    delete: async (key) => {
      await storage.delete(key);
    },
  };
}

/**
 * The shared deck library (spec §3). The Worker forwards `/api/decks` here with `stub.fetch` (so
 * `CF-Connecting-IP` arrives intact), and rooms call `load()` over Durable Object RPC.
 */
export class DeckLibrary extends DurableObject<Env> {
  /** Wrong-key counts per IP. In memory: they reset if the object is evicted. */
  private readonly failures = new FailureLog();
  private readonly store: DeckStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new DeckStore(libraryStorage(ctx.storage), () => crypto.randomUUID());
  }

  /** The decks a game asked for (RoomCore's `loadContent`). */
  load(req: ContentRequest): Promise<GameContent> {
    return this.store.load(req);
  }

  /**
   * Check order for a keyed request: method (405), key (503, 429, 401), the deck's 404, the body size
   * (413), parsing (400), then names and library caps (409).
   */
  async fetch(req: Request): Promise<Response> {
    const route = deckRoute(new URL(req.url).pathname);
    if (!route) return json({ error: "Not found." }, 404);

    if (route.kind === "list") {
      if (req.method === "GET") return json({ decks: await this.store.list() });
      if (req.method !== "POST") return methodNotAllowed();
      return (await this.denied(req)) ?? this.save(req, null);
    }

    switch (req.method) {
      case "GET":
        return (await this.denied(req)) ?? this.download(route.id);
      case "PUT":
        return (await this.denied(req)) ?? this.save(req, route.id);
      case "DELETE":
        return (await this.denied(req)) ?? this.remove(route.id);
      default:
        return methodNotAllowed();
    }
  }

  /** A response if the key check refuses the request, else null. */
  private async denied(req: Request): Promise<Response | null> {
    const auth = await authorize(this.env, req, Date.now(), this.failures);
    return auth.ok ? null : json({ error: auth.error }, auth.status);
  }

  private async download(id: string): Promise<Response> {
    const got = await this.store.get(id);
    return got.ok ? textFile(formatDeck(got.deck)) : json({ error: got.error }, got.status);
  }

  private async remove(id: string): Promise<Response> {
    const removed = await this.store.remove(id);
    return removed.ok ? noContent() : json({ error: removed.error }, removed.status);
  }

  /** `id` is null for a create (POST) and the deck's id for a replace (PUT). */
  private async save(req: Request, id: string | null): Promise<Response> {
    if (id !== null && !(await this.store.has(id))) return json({ error: "That deck doesn't exist." }, 404);

    const body = await readCapped(req, DECK_LIMITS.fileBytes);
    if (body === null) return json({ error: "The deck file is over 512 KB." }, 413);

    const parsed = parseDeck(body);
    const deck = validDeck(parsed);
    if (!deck) {
      const invalid: DeckApiError = {
        error: "That isn't a valid deck.",
        deckErrors: parsed.deckErrors,
        lineErrors: parsed.lineErrors,
        lineErrorCount: parsed.lineErrorCount,
      };
      return json(invalid, 400);
    }

    const now = Date.now();
    const saved = id === null ? await this.store.create(deck, now) : await this.store.replace(id, deck, now);
    if (!saved.ok) return json({ error: saved.error }, saved.status);
    const result: DeckSaved = { id: saved.id, warnings: parsed.lineErrors, warningCount: parsed.lineErrorCount };
    return json(result, id === null ? 201 : 200);
  }
}
