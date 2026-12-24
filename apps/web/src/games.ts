import { doodleClient } from "@party/doodle-dash/client";
import { fillClient } from "@party/fill-me-in/client";
import { loftyClient } from "@party/lofty/client";
import { puffClient } from "@party/puff-up/client";
import type { ClientGame } from "@party/ui";

/** Playable games, keyed by id, in the order the lobby lists them. */
export const clientGames: Record<string, ClientGame> = {
  [doodleClient.id]: doodleClient,
  [fillClient.id]: fillClient,
  [loftyClient.id]: loftyClient,
  [puffClient.id]: puffClient,
};

/** Own-property lookup, so ids like "constructor" or "__proto__" never resolve via Object.prototype. */
export function getClientGame(id: string): ClientGame | undefined {
  return Object.prototype.hasOwnProperty.call(clientGames, id) ? clientGames[id] : undefined;
}
