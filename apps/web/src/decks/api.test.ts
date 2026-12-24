import { afterEach, describe, expect, it, vi } from "vitest";
import { apiErrorText, createDeck, deleteDeck, downloadDeck, listDecks } from "./api";

describe("apiErrorText", () => {
  it("uses the server's own words when the body has an error", () => {
    expect(apiErrorText(409, { error: 'A deck called "Placeholder Deck" already exists.' })).toBe(
      'A deck called "Placeholder Deck" already exists.',
    );
    expect(apiErrorText(401, { error: "Wrong or missing edit key." })).toBe("Wrong or missing edit key.");
  });

  it("falls back to plain words for each status when the body says nothing", () => {
    expect(apiErrorText(401, undefined)).toBe("Wrong or missing edit key.");
    expect(apiErrorText(404, null)).toBe("That deck doesn't exist.");
    expect(apiErrorText(409, {})).toBe("That conflicts with a deck already in the library.");
    expect(apiErrorText(413, undefined)).toBe("The deck file is over 512 KB.");
    expect(apiErrorText(429, undefined)).toBe("Too many wrong keys. Wait a minute and try again.");
    // Our server always sends its 503 text as JSON; a bare 503 is Cloudflare's own (e.g. the daily limit).
    expect(apiErrorText(503, undefined)).toBe("The server had a problem. Try again in a moment.");
    expect(apiErrorText(500, undefined)).toBe("The server had a problem. Try again in a moment.");
    expect(apiErrorText(502, undefined)).toBe("The server had a problem. Try again in a moment.");
    expect(apiErrorText(400, undefined)).toBe("That isn't a valid deck.");
  });

  it("treats status 0 as being offline", () => {
    expect(apiErrorText(0, undefined)).toBe("Can't reach the server. Check your connection and try again.");
  });

  it("ignores bodies that are not an object with a text error", () => {
    expect(apiErrorText(500, "<html>Bad gateway</html>")).toBe("The server had a problem. Try again in a moment.");
    expect(apiErrorText(404, { error: 42 })).toBe("That deck doesn't exist.");
    expect(apiErrorText(404, { error: "   " })).toBe("That deck doesn't exist.");
    expect(apiErrorText(418, undefined)).toBe("Something went wrong (status 418).");
  });
});

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("the fetch wrappers", () => {
  it("sends the key as a bearer token and returns the saved deck", async () => {
    const fetchFn = stubFetch(async () => new Response(JSON.stringify({ id: "d1", warnings: [], warningCount: 0 }), { status: 201 }));
    const r = await createDeck("name: X", "my-key");
    expect(r).toEqual({ ok: true, value: { id: "d1", warnings: [], warningCount: 0 } });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("/api/decks");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer my-key");
    expect(init.body).toBe("name: X");
  });

  it("turns a server error into its plain text and keeps the detail", async () => {
    stubFetch(async () => new Response(JSON.stringify({ error: "Wrong or missing edit key." }), { status: 401 }));
    const r = await downloadDeck("d1", "bad");
    expect(r).toEqual({ ok: false, status: 401, error: "Wrong or missing edit key.", detail: { error: "Wrong or missing edit key." } });
  });

  it("survives a non-JSON error page", async () => {
    stubFetch(async () => new Response("<html>Bad gateway</html>", { status: 502 }));
    const r = await listDecks();
    expect(r).toMatchObject({ ok: false, status: 502, error: "The server had a problem. Try again in a moment." });
  });

  it("reports a network failure as status 0", async () => {
    stubFetch(async () => { throw new TypeError("Failed to fetch"); });
    const r = await deleteDeck("d1", "k");
    expect(r).toMatchObject({ ok: false, status: 0, error: "Can't reach the server. Check your connection and try again." });
  });

  it("refuses a key that cannot be sent in a header, without calling the network", async () => {
    const fetchFn = stubFetch(async () => new Response("", { status: 204 }));
    const r = await deleteDeck("d1", "key with é");
    expect(r).toMatchObject({ ok: false, status: 401, error: "Wrong or missing edit key." });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("lists decks and reads delete's 204", async () => {
    stubFetch(async (url, init) =>
      init.method === "DELETE"
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify({ decks: [{ id: "d1", name: "Placeholder Deck", spice: "mild", promptCount: 1, answerCount: 2, updatedAt: 5 }] }), { status: 200 }));
    const list = await listDecks();
    expect(list.ok && list.value.map((d) => d.name)).toEqual(["Placeholder Deck"]);
    expect(await deleteDeck("d1", "k")).toEqual({ ok: true, value: null });
  });
});
