import { makeRoomCode } from "@party/shared";
import { getServerByName, routePartykitRequest } from "partyserver";
import { LIBRARY_NAME } from "./deck-library";
import type { Env } from "./env";
import { deckRoute, isAllowedPartyPath } from "./routes";

export { Room } from "./room";
export { DeckLibrary } from "./deck-library";

/** Longest connection id (`_pk`) a client may ask for, and longest room URL. Ours are about 40 and 150. */
const MAX_PK = 64;
const MAX_ROOM_URL = 1_000;

async function createRoom(env: Env): Promise<Response> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = makeRoomCode();
    const hostKey = crypto.randomUUID();
    const stub = await getServerByName(env.Room, code);
    if (await stub.create(hostKey)) return Response.json({ code, hostKey });
  }
  return Response.json({ error: "Couldn't find a free room code. Try again." }, { status: 503 });
}

/** `/api/decks` and `/api/decks/<id>` go to the library object as-is, so `CF-Connecting-IP` arrives intact. */
function deckApi(req: Request, env: Env, pathname: string): Promise<Response> | Response {
  if (!deckRoute(pathname)) {
    return Response.json({ error: "Not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return env.DeckLibrary.get(env.DeckLibrary.idFromName(LIBRARY_NAME)).fetch(req);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/api/rooms" && req.method === "POST") return createRoom(env);
    if (url.pathname === "/api/decks" || url.pathname.startsWith("/api/decks/")) return deckApi(req, env, url.pathname);
    if (!isAllowedPartyPath(url.pathname)) return new Response("Not found", { status: 404 });
    // partyserver answers these with a stack trace. Our client sends none of them.
    if (req.url.length > MAX_ROOM_URL || (url.searchParams.get("_pk") ?? "").length > MAX_PK) return new Response("Bad request", { status: 400 });
    if (req.headers.has("x-partykit-props")) return new Response("Bad request", { status: 400 });
    return (await routePartykitRequest(req, env)) ?? new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
