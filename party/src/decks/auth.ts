/**
 * The deck edit key check (Fill Me In spec §3). Pure of Cloudflare imports so Node tests can reach
 * everything before the digest compare; `crypto.subtle.timingSafeEqual` exists only in workerd.
 */

export type AuthResult = { ok: true } | { ok: false; status: 401 | 429 | 503; error: string };

const WINDOW_MS = 60_000;
const MAX_FAILURES = 5;
const MAX_IPS = 1_000;
const MIN_SECRET_LENGTH = 24;

const ERRORS = {
  unset: "Deck editing isn't set up.",
  locked: "Too many wrong keys. Wait a minute and try again.",
  wrong: "Wrong or missing edit key.",
} as const;

/**
 * Wrong-key times per IP over a sliding 60 s window. Lives in the object's memory and resets on
 * eviction, which is fine for a friend site. Tracks at most 1,000 IPs: the one whose last failure is
 * oldest is dropped first, so a flood of fake IPs can't grow it without bound.
 */
export class FailureLog {
  private readonly byIp = new Map<string, number[]>();

  get size(): number {
    return this.byIp.size;
  }

  /** Failures from `ip` in the last 60 s. A failure exactly 60 s old no longer counts. */
  count(ip: string, now: number): number {
    const recent = this.recent(ip, now);
    if (recent.length === 0) this.byIp.delete(ip);
    return recent.length;
  }

  record(ip: string, now: number): void {
    const times = this.recent(ip, now);
    times.push(now);
    // Delete then set moves this IP to the end of the Map's insertion order: the newest.
    this.byIp.delete(ip);
    this.byIp.set(ip, times);
    if (this.byIp.size > MAX_IPS) {
      const oldest = this.byIp.keys().next().value;
      if (oldest !== undefined) this.byIp.delete(oldest);
    }
  }

  private recent(ip: string, now: number): number[] {
    return (this.byIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  }
}

type TimingSafe = SubtleCrypto & { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean };

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

/**
 * Checks a keyed request, in this order:
 * 1. the secret (trimmed) is set and at least 24 characters, else 503 (fails closed);
 * 2. this IP has fewer than 5 failures in the last minute, else 429, even for a correct key, and
 *    before any digest is computed;
 * 3. `Authorization: Bearer <key>` is present (key trimmed), else 401, recorded;
 * 4. the SHA-256 digests of key and secret match (constant time), else 401, recorded.
 * Digests make both sides the same length, so the compare can't leak the secret's length.
 */
export async function authorize(
  env: { DECKS_EDIT_KEY?: string },
  req: Request,
  now: number,
  failures: FailureLog,
): Promise<AuthResult> {
  const secret = (env.DECKS_EDIT_KEY ?? "").trim();
  if (secret.length < MIN_SECRET_LENGTH) return { ok: false, status: 503, error: ERRORS.unset };

  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  if (failures.count(ip, now) >= MAX_FAILURES) return { ok: false, status: 429, error: ERRORS.locked };

  const key = /^Bearer\s+(.*)$/i.exec(req.headers.get("Authorization") ?? "")?.[1]?.trim() ?? "";
  if (key !== "") {
    const [given, expected] = await Promise.all([sha256(key), sha256(secret)]);
    if ((crypto.subtle as TimingSafe).timingSafeEqual(given, expected)) return { ok: true };
  }
  failures.record(ip, now);
  return { ok: false, status: 401, error: ERRORS.wrong };
}
