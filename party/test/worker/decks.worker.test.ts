import { SELF, env, runInDurableObject } from "cloudflare:test";
import { DECK_LIMITS, LIBRARY_LIMITS, formatDeck, parseDeck, utf8Bytes, validDeck } from "@party/shared";
import type { Deck, DeckApiError, DeckSaved, DeckSummary } from "@party/shared";
import { describe, expect, it } from "vitest";
import { DeckLibrary, LIBRARY_NAME } from "../../src/deck-library";
import type { Env } from "../../src/env";

const KEY = String(env.DECKS_EDIT_KEY);
const GOOD_IP = "198.51.100.1";

let nextIp = 0;
/** A new address for every call that may fail the key check, so lockouts never leak between tests. */
const freshIp = (): string => `203.0.113.${(nextIp = (nextIp % 250) + 1)}`;

interface CallOpts {
  /** The edit key to send: the real one by default, `null` to send none. */
  key?: string | null;
  ip?: string;
  body?: string;
}

function call(method: string, path: string, opts: CallOpts = {}): Promise<Response> {
  const key = opts.key === undefined ? KEY : opts.key;
  const headers: Record<string, string> = { "CF-Connecting-IP": opts.ip ?? (key === KEY ? GOOD_IP : freshIp()) };
  if (key !== null) headers.Authorization = `Bearer ${key}`;
  return SELF.fetch(`https://party.test${path}`, { method, headers, body: opts.body });
}

async function listDecks(): Promise<DeckSummary[]> {
  const res = await call("GET", "/api/decks");
  expect(res.status).toBe(200);
  return (await res.json<{ decks: DeckSummary[] }>()).decks;
}

/** Deletes every deck. Call first in each test. */
async function resetLibrary(): Promise<void> {
  for (const d of await listDecks()) expect((await call("DELETE", `/api/decks/${d.id}`)).status).toBe(204);
}

const deckText = (name: string, prompts: string[], answers: string[], spice: Deck["spice"] = "mild"): string =>
  formatDeck({ name, spice, prompts, answers });
const prompts = (n: number, tag = ""): string[] => Array.from({ length: n }, (_, i) => `Prompt ${tag}${i + 1} ___.`);
const answers = (n: number, tag = ""): string[] => Array.from({ length: n }, (_, i) => `Answer ${tag}${i + 1}.`);
/** What the server stores and downloads for `text`: parsed, then formatted. */
function canonical(text: string): string {
  const deck = validDeck(parseDeck(text));
  if (!deck) throw new Error("test deck is not valid");
  return formatDeck(deck);
}

async function createDeck(text: string): Promise<string> {
  const res = await call("POST", "/api/decks", { body: text });
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json<DeckSaved>()).id;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("deck library API", () => {
  it("creates, lists, downloads, replaces and deletes a deck", async () => {
    await resetLibrary();
    const text = deckText("Placeholder Deck", ["Prompt 1 ___.", "___ + ___ = Prompt 2."], ["Answer 1.", "Answer 2.", "Answer 3."]);

    const created = await call("POST", "/api/decks", { body: text });
    expect(created.status).toBe(201);
    const saved = await created.json<DeckSaved>();
    expect(saved).toEqual({ id: expect.any(String), warnings: [], warningCount: 0 });

    const [first] = await listDecks();
    expect(first).toEqual({
      id: saved.id,
      name: "Placeholder Deck",
      spice: "mild",
      promptCount: 2,
      answerCount: 3,
      updatedAt: expect.any(Number),
    });

    const download = await call("GET", `/api/decks/${saved.id}`);
    expect(download.status).toBe(200);
    expect(download.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(download.headers.get("Cache-Control")).toBe("no-store");
    expect(await download.text()).toBe(canonical(text));

    await sleep(20);
    const newText = deckText("Placeholder Deck", prompts(3), ["Answer 1."], "spicy");
    const replaced = await call("PUT", `/api/decks/${saved.id}`, { body: newText });
    expect(replaced.status).toBe(200);
    expect((await replaced.json<DeckSaved>()).id).toBe(saved.id);
    const [second] = await listDecks();
    expect(second).toMatchObject({ id: saved.id, spice: "spicy", promptCount: 3, answerCount: 1 });
    expect(second?.updatedAt).toBeGreaterThan(first?.updatedAt ?? Infinity);
    expect(await (await call("GET", `/api/decks/${saved.id}`)).text()).toBe(canonical(newText));

    const removed = await call("DELETE", `/api/decks/${saved.id}`);
    expect(removed.status).toBe(204);
    expect(await removed.text()).toBe("");
    expect(await listDecks()).toEqual([]);

    const gone = await call("GET", `/api/decks/${saved.id}`);
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ error: "That deck doesn't exist." });
  });

  it("lists decks sorted by name ignoring case, with no card text, and needs no key", async () => {
    await resetLibrary();
    for (const name of ["banana", "Cherry", "Apple"]) await createDeck(deckText(name, ["Prompt 1 ___."], ["Answer 1."]));
    const res = await call("GET", "/api/decks", { key: null });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Type")).toContain("application/json");
    const body = await res.json<{ decks: DeckSummary[] }>();
    expect(body.decks.map((d) => d.name)).toEqual(["Apple", "banana", "Cherry"]);
    for (const d of body.decks) {
      expect(Object.keys(d).sort()).toEqual(["answerCount", "id", "name", "promptCount", "spice", "updatedAt"]);
    }
    expect(JSON.stringify(body)).not.toContain("Answer 1.");
  });

  it("saves a deck with line errors and returns them as warnings", async () => {
    await resetLibrary();
    const text = "name: Placeholder Deck\nspice: mild\n\n[prompts]\nPrompt 1 ___.\nToo ___ many ___ ___ ___.\n\n[answers]\nAnswer 1.\n";
    const res = await call("POST", "/api/decks", { body: text });
    expect(res.status).toBe(201);
    const saved = await res.json<DeckSaved>();
    expect(saved.warningCount).toBe(1);
    expect(saved.warnings).toEqual([{ line: 6, reason: expect.stringContaining("4 blanks") }]);
    expect(await listDecks()).toMatchObject([{ promptCount: 1, answerCount: 1 }]);
  });

  it("answers 400 with deck errors and line errors when the text is not a valid deck", async () => {
    await resetLibrary();
    for (const [method, path] of [["POST", "/api/decks"] as const, ["PUT", `/api/decks/${await createDeck(deckText("Placeholder Deck", ["Prompt 1 ___."], ["Answer 1."]))}`] as const]) {
      const res = await call(method, path, { body: "hello there\n" });
      expect(res.status).toBe(400);
      const body = await res.json<DeckApiError>();
      expect(body.error).toBe("That isn't a valid deck.");
      expect(body.deckErrors?.length).toBeGreaterThan(0);
      expect(body.lineErrors?.length).toBeGreaterThan(0);
      expect(body.lineErrorCount).toBe(body.lineErrors?.length);
    }
    expect(await listDecks()).toHaveLength(1);
  });

  it("answers 401 to every keyed method without a key or with a wrong one, before it looks for the deck", async () => {
    await resetLibrary();
    const id = await createDeck(deckText("Placeholder Deck", ["Prompt 1 ___."], ["Answer 1."]));
    const body = deckText("Placeholder B", ["Prompt 1 ___."], ["Answer 1."]);
    const cases: [string, string][] = [
      ["POST", "/api/decks"],
      ["GET", `/api/decks/${id}`],
      ["PUT", `/api/decks/${id}`],
      ["DELETE", `/api/decks/${id}`],
      ["DELETE", "/api/decks/does-not-exist"],
    ];
    for (const key of [null, "wrong-key"]) {
      for (const [method, path] of cases) {
        // A GET request can't carry a body.
        const res = await call(method, path, { key, body: method === "GET" ? undefined : body });
        expect(res.status, `${method} ${path} key=${key}`).toBe(401);
        expect(await res.json()).toEqual({ error: "Wrong or missing edit key." });
      }
    }
    expect(await listDecks()).toHaveLength(1);
  });

  it("answers 404 for an unknown deck on download, replace and delete", async () => {
    await resetLibrary();
    const body = deckText("Placeholder Deck", ["Prompt 1 ___."], ["Answer 1."]);
    for (const method of ["GET", "PUT", "DELETE"]) {
      const res = await call(method, "/api/decks/does-not-exist", { body: method === "PUT" ? body : undefined });
      expect(res.status, method).toBe(404);
      expect(await res.json()).toEqual({ error: "That deck doesn't exist." });
    }
  });

  it("answers 405 for other methods on the deck routes, with no key needed", async () => {
    await resetLibrary();
    const id = await createDeck(deckText("Placeholder Deck", ["Prompt 1 ___."], ["Answer 1."]));
    const cases: [string, string][] = [
      ["PUT", "/api/decks"],
      ["DELETE", "/api/decks"],
      ["PATCH", "/api/decks"],
      ["POST", `/api/decks/${id}`],
      ["PATCH", `/api/decks/${id}`],
    ];
    for (const [method, path] of cases) {
      const res = await call(method, path, { key: null });
      expect(res.status, `${method} ${path}`).toBe(405);
      expect(await res.json()).toEqual({ error: "Method not allowed." });
    }
    expect(await listDecks()).toHaveLength(1);
  });

  it("answers 404 from the Worker for paths that are not deck routes", async () => {
    for (const path of ["/api/decks/", "/api/decks/a/b", "/api/decks/bad!id", "/api/decks/bad%20id", `/api/decks/${"a".repeat(65)}`]) {
      const res = await call("GET", path);
      expect(res.status, path).toBe(404);
      expect(await res.json(), path).toEqual({ error: "Not found." });
    }
  });

  it("refuses the requests partyserver would answer with a stack trace", async () => {
    const long = await SELF.fetch(`https://party.test/parties/room/BCDF?_pk=${"x".repeat(300)}`, { headers: { Upgrade: "websocket" } });
    const props = await SELF.fetch("https://party.test/parties/room/BCDF", { headers: { "x-partykit-props": "{bad" } });
    const url = await SELF.fetch(`https://party.test/parties/room/BCDF?x=${"x".repeat(2_000)}`, { headers: { Upgrade: "websocket" } });
    for (const res of [long, props, url]) {
      expect(res.status).toBe(400);
      expect(await res.text()).toBe("Bad request");
    }
  });

  it("leaves the party route to the library closed", async () => {
    const res = await SELF.fetch("https://party.test/parties/deck-library/main");
    expect(res.status).toBe(404);
  });

  it("answers 409 for a duplicate name ignoring case, on create and on replace", async () => {
    await resetLibrary();
    const a = await createDeck(deckText("Placeholder A", ["Prompt 1 ___."], ["Answer 1."]));
    const b = await createDeck(deckText("Placeholder B", ["Prompt 1 ___."], ["Answer 1."]));

    const dup = await call("POST", "/api/decks", { body: deckText("PLACEHOLDER a", ["Prompt 1 ___."], ["Answer 1."]) });
    expect(dup.status).toBe(409);
    expect(await dup.json()).toEqual({ error: 'A deck called "PLACEHOLDER a" already exists.' });

    const clash = await call("PUT", `/api/decks/${b}`, { body: deckText("placeholder A", ["Prompt 1 ___."], ["Answer 1."]) });
    expect(clash.status).toBe(409);

    // A deck keeps its own name, in any case.
    const same = await call("PUT", `/api/decks/${a}`, { body: deckText("PLACEHOLDER A", ["Prompt 1 ___."], ["Answer 2."]) });
    expect(same.status).toBe(200);
    expect(await listDecks()).toHaveLength(2);
  });

  it("answers 413 for a body one byte over 512 KB, and not for exactly 512 KB", async () => {
    await resetLibrary();
    const limit = DECK_LIMITS.fileBytes;
    const over = await call("POST", "/api/decks", { body: "x".repeat(limit + 1) });
    expect(over.status).toBe(413);
    expect(await over.json()).toEqual({ error: "The deck file is over 512 KB." });

    const atLimit = await call("POST", "/api/decks", { body: "x".repeat(limit) });
    expect(atLimit.status).toBe(400);

    const id = await createDeck(deckText("Placeholder Deck", ["Prompt 1 ___."], ["Answer 1."]));
    expect((await call("PUT", `/api/decks/${id}`, { body: "x".repeat(limit + 1) })).status).toBe(413);
  });

  it("checks the key, then the deck, then the body size", async () => {
    await resetLibrary();
    const big = "x".repeat(DECK_LIMITS.fileBytes + 1);
    expect((await call("PUT", "/api/decks/does-not-exist", { body: big })).status).toBe(404);
    expect((await call("POST", "/api/decks", { key: "wrong-key", body: big })).status).toBe(401);
  });

  it("answers 429 after 5 wrong keys from one IP, even for the correct key, and not for other IPs", async () => {
    await resetLibrary();
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      expect((await call("GET", "/api/decks/some-deck", { key: "wrong-key", ip })).status, `try ${i + 1}`).toBe(401);
    }
    const wrong = await call("GET", "/api/decks/some-deck", { key: "wrong-key", ip });
    expect(wrong.status).toBe(429);
    expect(await wrong.json()).toEqual({ error: "Too many wrong keys. Wait a minute and try again." });

    const correct = await call("GET", "/api/decks/some-deck", { key: KEY, ip });
    expect(correct.status).toBe(429);

    expect((await call("GET", "/api/decks/some-deck", { key: KEY, ip: freshIp() })).status).toBe(404);
    // The public list has no key check, so a locked-out IP can still read it.
    expect((await call("GET", "/api/decks", { key: null, ip })).status).toBe(200);
  });

  it("fails closed with 503 when the secret is missing or too short", async () => {
    const stub = env.DeckLibrary.get(env.DeckLibrary.idFromName("fail-closed-test"));
    await runInDurableObject(stub, async (_instance, state) => {
      for (const secret of [undefined, "short-secret"]) {
        const library = new DeckLibrary(state, { DECKS_EDIT_KEY: secret } as unknown as Env);
        const res = await library.fetch(
          new Request("https://party.test/api/decks", {
            method: "POST",
            headers: { Authorization: `Bearer ${KEY}`, "CF-Connecting-IP": freshIp() },
            body: "name: x",
          }),
        );
        expect(res.status, String(secret)).toBe(503);
        expect(await res.json()).toEqual({ error: "Deck editing isn't set up." });
      }
    });
  });
});

describe("deck library caps", () => {
  it("allows 100 decks and refuses the 101st", async () => {
    await resetLibrary();
    const ids: string[] = [];
    for (let i = 1; i <= LIBRARY_LIMITS.decks; i++) ids.push(await createDeck(deckText(`Placeholder ${i}`, ["Prompt 1 ___."], ["Answer 1."])));
    const res = await call("POST", "/api/decks", { body: deckText("Placeholder 101", ["Prompt 1 ___."], ["Answer 1."]) });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "The library is full: at most 100 decks." });
    expect(await listDecks()).toHaveLength(100);

    // A replace is not a new deck, so it still works at 100.
    const replace = await call("PUT", `/api/decks/${ids[0]}`, { body: deckText("Placeholder 1", ["Prompt 1 ___."], ["Answer 2."]) });
    expect(replace.status).toBe(200);
    expect((await call("DELETE", `/api/decks/${ids[0]}`)).status).toBe(204);
    await createDeck(deckText("Placeholder 101", ["Prompt 1 ___."], ["Answer 1."]));
  });

  it("allows 30,000 cards in all and refuses one more", async () => {
    await resetLibrary();
    const perDeck = DECK_LIMITS.cardsMax;
    const decks = LIBRARY_LIMITS.cards / perDeck;
    const ids: string[] = [];
    for (let d = 1; d <= decks; d++) ids.push(await createDeck(deckText(`Placeholder ${d}`, [], answers(perDeck, `${d}-`))));
    const res = await call("POST", "/api/decks", { body: deckText("Placeholder extra", [], ["Answer 1."]) });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "The library is full: at most 30,000 cards in all." });

    // Replacing a full deck by one the same size works: its own old cards don't count.
    const same = await call("PUT", `/api/decks/${ids[0]}`, { body: deckText("Placeholder 1", [], answers(perDeck, "new-")) });
    expect(same.status).toBe(200);
    // One card fewer frees room for a one-card deck.
    expect((await call("PUT", `/api/decks/${ids[0]}`, { body: deckText("Placeholder 1", [], answers(perDeck - 1, "new-")) })).status).toBe(200);
    await createDeck(deckText("Placeholder extra", [], ["Answer 1."]));
  });

  it("stops at 6 MB of card text, counting UTF-8 bytes", async () => {
    await resetLibrary();
    // Two-byte characters run the bytes out long before the 30,000 cards: each card is 200 code points.
    const perDeck = 1000;
    const card = (d: number, i: number): string => `Answer ${d}-${i} `.padEnd(DECK_LIMITS.cardMax, "é");
    const textFor = (d: number): string => deckText(`Placeholder ${d}`, [], Array.from({ length: perDeck }, (_, i) => card(d, i)));

    const bytesPerDeck = Array.from({ length: perDeck }, (_, i) => utf8Bytes(card(1, i))).reduce((a, b) => a + b, 0);
    expect(new TextEncoder().encode(textFor(1)).byteLength).toBeLessThan(DECK_LIMITS.fileBytes);
    const fits = Math.floor(LIBRARY_LIMITS.cardBytes / bytesPerDeck);
    expect(fits * perDeck).toBeLessThan(LIBRARY_LIMITS.cards);

    for (let d = 1; d <= fits; d++) await createDeck(textFor(d));
    const res = await call("POST", "/api/decks", { body: textFor(fits + 1) });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "The library is full: at most 6 MB of card text in all." });
    expect(await listDecks()).toHaveLength(fits);
  });

  it("loads a library at the card cap within the 5 s start timeout", async () => {
    await resetLibrary();
    const perDeck = DECK_LIMITS.cardsMax;
    for (let d = 1; d <= LIBRARY_LIMITS.cards / perDeck; d++) {
      await createDeck(deckText(`Placeholder ${d}`, prompts(perDeck / 2, `${d}-`), answers(perDeck / 2, `${d}-`)));
    }
    const stub = env.DeckLibrary.get(env.DeckLibrary.idFromName(LIBRARY_NAME));
    const started = Date.now();
    const content = await stub.load({ decks: "all" });
    const elapsed = Date.now() - started;
    expect(content.decks).toHaveLength(LIBRARY_LIMITS.cards / perDeck);
    expect(content.decks.reduce((n, d) => n + d.prompts.length + d.answers.length, 0)).toBe(LIBRARY_LIMITS.cards);
    expect(elapsed).toBeLessThan(5_000);
  });
});

describe("deck library load() over RPC", () => {
  it("returns listed decks in request order, dropping unknown and repeated ids", async () => {
    await resetLibrary();
    const a = await createDeck(deckText("Placeholder A", ["Prompt 1 ___."], ["Answer 1."]));
    const b = await createDeck(deckText("Placeholder B", [], ["Answer 2."], "wild"));
    const stub = env.DeckLibrary.get(env.DeckLibrary.idFromName(LIBRARY_NAME));

    const some = await stub.load({ decks: [b, "gone", a, b] });
    expect(some.decks.map((d) => d.id)).toEqual([b, a]);
    expect(some.decks[0]).toEqual({ id: b, name: "Placeholder B", spice: "wild", prompts: [], answers: ["Answer 2."] });

    expect((await stub.load({ decks: "all" })).decks.map((d) => d.id)).toEqual([a, b]);
    expect(await stub.load({ decks: ["gone"] })).toEqual({ decks: [] });
  });
});
