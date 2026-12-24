import type { DeckApiError, DeckSaved, DeckSummary } from "@party/shared";

/** `status` 0 means no response at all (offline, blocked). A key that can't go in a header gets a local 401. */
export type ApiResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string; detail: DeckApiError | null };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The text to show for any failure. The server's own `error` wins; every other case has a fallback. */
export function apiErrorText(status: number, body: unknown): string {
  if (isObject(body) && typeof body.error === "string" && body.error.trim()) return body.error.trim();
  switch (status) {
    case 0: return "Can't reach the server. Check your connection and try again.";
    case 400: return "That isn't a valid deck.";
    case 401: return "Wrong or missing edit key.";
    case 404: return "That deck doesn't exist.";
    case 409: return "That conflicts with a deck already in the library.";
    case 413: return "The deck file is over 512 KB.";
    case 429: return "Too many wrong keys. Wait a minute and try again.";
  }
  if (status >= 500) return "The server had a problem. Try again in a moment.";
  return `Something went wrong (status ${status}).`;
}

interface Raw { status: number; text: string }

/** Printable ASCII, spaces included (the server trims and accepts them): anything else can't go in a header. */
const HEADER_SAFE_KEY = /^[\x20-\x7e]+$/;

async function send(path: string, method: string, key: string | null, body?: string): Promise<Raw> {
  const headers: Record<string, string> = {};
  if (key !== null) headers.Authorization = `Bearer ${key}`;
  if (body !== undefined) headers["Content-Type"] = "text/plain; charset=utf-8";
  try {
    const res = await fetch(path, { method, headers, body, cache: "no-store" });
    return { status: res.status, text: await res.text() };
  } catch {
    return { status: 0, text: "" };
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function fail<T>(raw: Raw): ApiResult<T> {
  const body = parseJson(raw.text);
  const detail = isObject(body) && typeof body.error === "string" ? (body as unknown as DeckApiError) : null;
  return { ok: false, status: raw.status, error: apiErrorText(raw.status, body), detail };
}

function badKey<T>(): ApiResult<T> {
  return { ok: false, status: 401, error: apiErrorText(401, undefined), detail: null };
}

function toSaved(body: unknown): DeckSaved | null {
  if (!isObject(body) || typeof body.id !== "string") return null;
  const warnings = Array.isArray(body.warnings) ? (body.warnings as DeckSaved["warnings"]) : [];
  const warningCount = typeof body.warningCount === "number" ? body.warningCount : warnings.length;
  return { id: body.id, warnings, warningCount };
}

export async function listDecks(): Promise<ApiResult<DeckSummary[]>> {
  const raw = await send("/api/decks", "GET", null);
  if (raw.status !== 200) return fail(raw);
  const body = parseJson(raw.text);
  if (isObject(body) && Array.isArray(body.decks)) return { ok: true, value: body.decks as DeckSummary[] };
  return fail({ status: 500, text: "" });
}

export async function downloadDeck(id: string, key: string): Promise<ApiResult<string>> {
  if (!HEADER_SAFE_KEY.test(key)) return badKey();
  const raw = await send(`/api/decks/${encodeURIComponent(id)}`, "GET", key);
  return raw.status === 200 ? { ok: true, value: raw.text } : fail(raw);
}

async function save(method: "POST" | "PUT", path: string, text: string, key: string, okStatus: number): Promise<ApiResult<DeckSaved>> {
  if (!HEADER_SAFE_KEY.test(key)) return badKey();
  const raw = await send(path, method, key, text);
  if (raw.status !== okStatus) return fail(raw);
  const saved = toSaved(parseJson(raw.text));
  return saved ? { ok: true, value: saved } : fail({ status: 500, text: "" });
}

export const createDeck = (text: string, key: string) => save("POST", "/api/decks", text, key, 201);

export const replaceDeck = (id: string, text: string, key: string) =>
  save("PUT", `/api/decks/${encodeURIComponent(id)}`, text, key, 200);

export async function deleteDeck(id: string, key: string): Promise<ApiResult<null>> {
  if (!HEADER_SAFE_KEY.test(key)) return badKey();
  const raw = await send(`/api/decks/${encodeURIComponent(id)}`, "DELETE", key);
  return raw.status === 204 ? { ok: true, value: null } : fail(raw);
}
