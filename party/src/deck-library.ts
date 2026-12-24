import type { ContentRequest, GameContent } from "@party/shared";
import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";

/** The deck library's one instance. */
export const LIBRARY_NAME = "main";

/** The shared deck library (spec §3). Task 3 implements the HTTP API and load(). */
export class DeckLibrary extends DurableObject<Env> {
  async load(_req: ContentRequest): Promise<GameContent> {
    return { decks: [] };
  }

  async fetch(_req: Request): Promise<Response> {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
}
