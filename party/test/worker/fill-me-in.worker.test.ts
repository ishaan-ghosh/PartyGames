import type { FillState, FillView } from "@party/fill-me-in/rules";
import { SELF, env, evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import type { SavedRoom } from "../../src/room-core";

// Fill Me In through the real Worker, Room and DeckLibrary objects. Each test makes its own decks with
// its own names and picks them by id, so it never depends on what else is in the library.

type Msg = { type: string; [k: string]: unknown };
type RoomMsg = {
  phase: "lobby" | "playing";
  gameId: string;
  settings: unknown;
  players: { id: string; name: string }[];
  lastResults: { name: string; score: number }[] | null;
};

const KEYED = { Authorization: `Bearer ${String(env.DECKS_EDIT_KEY)}`, "CF-Connecting-IP": "198.51.100.7" };

/** A placeholder deck file: `prompts` one-blank prompts and `answers` answers. */
function deckText(name: string, prompts: number, answers: number): string {
  return [
    `name: ${name}`,
    "spice: mild",
    "",
    "[prompts]",
    ...Array.from({ length: prompts }, (_, i) => `Prompt ${i + 1} ___.`),
    "",
    "[answers]",
    ...Array.from({ length: answers }, (_, i) => `Answer ${i + 1}.`),
    "",
  ].join("\n");
}

async function createDeck(text: string): Promise<string> {
  const res = await SELF.fetch("https://party.test/api/decks", { method: "POST", headers: KEYED, body: text });
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json<{ id: string }>()).id;
}

async function deleteDeck(id: string): Promise<void> {
  const res = await SELF.fetch(`https://party.test/api/decks/${id}`, { method: "DELETE", headers: KEYED });
  expect(res.status).toBe(204);
}

async function createRoom() {
  const res = await SELF.fetch("https://party.test/api/rooms", { method: "POST" });
  expect(res.status).toBe(200);
  return res.json<{ code: string; hostKey: string }>();
}

async function open(code: string) {
  const res = await SELF.fetch(`https://party.test/parties/room/${code}`, { headers: { Upgrade: "websocket" } });
  const ws = res.webSocket;
  if (!ws) throw new Error(`expected a websocket, got status ${res.status}`);
  ws.accept();
  const messages: Msg[] = [];
  ws.addEventListener("message", (e) => {
    messages.push(JSON.parse(String(e.data)));
  });
  const send = (m: unknown) => ws.send(JSON.stringify(m));
  return { ws, messages, send };
}
type Client = Awaited<ReturnType<typeof open>>;

const stubFor = (code: string) => env.Room.get(env.Room.idFromName(code));
const lastOf = (c: Client, type: string) => c.messages.filter((m) => m.type === type).at(-1);
const lastView = (c: Client) => lastOf(c, "view")?.payload as FillView | undefined;
const lastRoom = (c: Client) => (lastOf(c, "room") as { room: RoomMsg } | undefined)?.room;
const savedRoom = (code: string) => runInDurableObject(stubFor(code), (_r, state) => state.storage.get<SavedRoom>("room"));

async function hello(c: Client, m: Record<string, unknown>) {
  c.send({ type: "hello", role: "player", ...m });
  await vi.waitFor(() => expect(lastOf(c, "welcome")).toBeDefined());
  return lastOf(c, "welcome") as unknown as { token: string; you: { id: string } };
}

const SETTINGS = (decks: string[]) => ({ decks, judgeTurns: 1, playTime: 60, writeIns: 2 });

/** Ana (host, on her phone), Ben and Cy in a lobby, with Fill Me In and exactly `decks` chosen. */
async function fillLobby(decks: string[]) {
  const { code, hostKey } = await createRoom();
  const a = await open(code);
  const b = await open(code);
  const c = await open(code);
  await hello(a, { name: "Ana", hostKey });
  const ben = await hello(b, { name: "Ben" });
  await hello(c, { name: "Cy" });
  await vi.waitFor(() => expect(lastRoom(a)?.players).toHaveLength(3));
  a.send({ type: "host", cmd: { cmd: "selectGame", gameId: "fill-me-in" } });
  a.send({ type: "host", cmd: { cmd: "updateSettings", settings: SETTINGS(decks) } });
  await vi.waitFor(() => expect(lastRoom(a)).toMatchObject({ gameId: "fill-me-in", settings: SETTINGS(decks) }));
  const start = () => a.send({ type: "host", cmd: { cmd: "start" } });
  const close = () => [a, b, c].forEach((x) => x.ws.close());
  return { code, a, b, c, benToken: ben.token, start, close };
}

describe("Fill Me In in a real room", () => {
  it("starts with cards from the library: three rounds, 7 distinct answers each, Ana judging", async () => {
    const id = await createDeck(deckText("Placeholder Deck A", 6, 40));
    const g = await fillLobby([id]);
    g.start();
    await vi.waitFor(() => expect(lastView(g.c)?.phase).toBe("play"));
    for (const p of [g.a, g.b, g.c]) {
      const v = lastView(p)!;
      expect(v.rounds).toBe(3);
      expect(v.prompt!.text).toMatch(/^Prompt \d+ _{3}\.$/);
      expect(v.you!.hand).toHaveLength(7);
      for (const card of v.you!.hand) expect(card.text).toMatch(/^Answer \d+\.$/);
    }
    expect(lastView(g.a)!.you!.judging).toBe(true); // Ana joined first
    const held = [g.a, g.b, g.c].flatMap((p) => lastView(p)!.you!.hand.map((h) => h.text));
    expect(new Set(held).size).toBe(21);
    g.close();
  });

  it("refuses the start when the picked deck was deleted, tells only the host, and stays in the lobby", async () => {
    const id = await createDeck(deckText("Placeholder Deck B", 6, 40));
    const g = await fillLobby([id]);
    await deleteDeck(id);
    g.start();
    await vi.waitFor(() =>
      expect(lastOf(g.a, "error")).toMatchObject({ code: "CANT_START", message: "None of the chosen decks exist any more. Pick decks again." }),
    );
    expect(lastRoom(g.a)!.phase).toBe("lobby");
    expect(g.b.messages.some((m) => m.type === "error")).toBe(false);
    g.close();
  });

  it("keeps the kept cards in their own parts, and a hibernated room plays on with them", async () => {
    const id = await createDeck(deckText("Placeholder Deck C", 6, 40));
    const g = await fillLobby([id]);
    g.start();
    await vi.waitFor(() => expect(lastView(g.c)?.phase).toBe("play"));
    // The room record holds only indices; the card text is in parts written once at start.
    // 3 players, 1 judge turn: 3 prompts, and 7 × 3 + 3 × 1 × 2 = 27 answers.
    await vi.waitFor(async () => expect([...((await savedRoom(g.code))!.parts ?? [])].sort()).toEqual(["cards.a.0", "cards.p.0"]));
    const saved = (await savedRoom(g.code))!;
    const record = saved.gameState as FillState;
    expect(record.cards).toEqual({ prompts: [], answers: [] });
    expect([record.promptCount, record.answerCount]).toEqual([3, 27]);
    const part = await runInDurableObject(stubFor(g.code), (_r, state) => state.storage.get<string[]>("part:cards.a.0"));
    expect(part).toHaveLength(27);

    const before = { prompt: lastView(g.b)!.prompt, ben: lastView(g.b)!.you!.hand, cy: lastView(g.c)!.you!.hand };
    await evictDurableObject(stubFor(g.code));
    // Ben's play wakes a fresh instance, which restores the cards from the parts.
    const played = before.ben[0]!;
    g.b.send({ type: "action", payload: { t: "play", answers: [{ card: played.id }] } });
    await vi.waitFor(() => expect(lastView(g.b)!.you!.played).toEqual([played.text]));
    expect(lastView(g.b)!.prompt).toEqual(before.prompt);
    expect(lastView(g.b)!.you!.hand).toEqual(before.ben.slice(1));
    // Cy's copy of the same broadcast, not his view from before the wake.
    await vi.waitFor(() => expect(lastView(g.c)!.players.find((p) => p.name === "Ben")!.played).toBe(true));
    expect(lastView(g.c)!.you!.hand).toEqual(before.cy);
    g.close();
  });

  it("ends the game with the scores as they stand when a card part is lost", async () => {
    const id = await createDeck(deckText("Placeholder Deck D", 6, 40));
    const g = await fillLobby([id]);
    g.start();
    await vi.waitFor(async () => expect((await savedRoom(g.code))!.parts?.length).toBe(2));
    await runInDurableObject(stubFor(g.code), (_r, state) => state.storage.delete("part:cards.a.0"));
    await evictDurableObject(stubFor(g.code));
    // Ben comes back on a new socket: the woken room couldn't restore the cards, so it is back in the lobby.
    const b2 = await open(g.code);
    await hello(b2, { token: g.benToken });
    await vi.waitFor(() => expect(lastRoom(b2)?.phase).toBe("lobby"));
    expect(lastRoom(b2)!.lastResults!.map((r) => [r.name, r.score]).sort()).toEqual([["Ana", 0], ["Ben", 0], ["Cy", 0]]);
    b2.ws.close();
    g.close();
  });
});
