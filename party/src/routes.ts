import { isRoomCode } from "@party/shared";

/**
 * Only `/parties/room/<CODE>` may reach a Durable Object: anything else under `/parties/` would otherwise
 * spin up (and wipe) a Durable Object per junk name. Splits the path the same way partyserver's router does.
 */
export function isAllowedPartyPath(pathname: string): boolean {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "parties") return true; // not a party route; the router ignores it
  return parts[1] === "room" && isRoomCode(parts[2] ?? "");
}

const DECK_ID = /^[A-Za-z0-9-]{1,64}$/;

export type DeckRoute = { kind: "list" } | { kind: "deck"; id: string };

/**
 * `/api/decks` and `/api/decks/<id>` only. A trailing slash, deeper paths and ids with other
 * characters are not deck routes; the Worker answers 404 for them.
 */
export function deckRoute(pathname: string): DeckRoute | null {
  if (pathname === "/api/decks") return { kind: "list" };
  const m = /^\/api\/decks\/([^/]+)$/.exec(pathname);
  const id = m?.[1];
  return id !== undefined && DECK_ID.test(id) ? { kind: "deck", id } : null;
}
