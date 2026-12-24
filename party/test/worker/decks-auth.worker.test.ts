import { describe, expect, it } from "vitest";
import { authorize, FailureLog } from "../../src/decks/auth";

const SECRET = "workers-auth-test-key-0123456789";
const IP = "203.0.113.9";

function req(authorization?: string, ip: string = IP): Request {
  const headers: Record<string, string> = { "CF-Connecting-IP": ip };
  if (authorization !== undefined) headers.Authorization = authorization;
  return new Request("https://party.test/api/decks", { method: "POST", headers });
}

describe("authorize in workerd", () => {
  it("accepts the correct key and does not count it", async () => {
    const log = new FailureLog();
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req(`Bearer ${SECRET}`), 1_000, log)).toEqual({ ok: true });
    expect(log.count(IP, 1_000)).toBe(0);
  });

  it("refuses a wrong key with 401 and counts it", async () => {
    const log = new FailureLog();
    const res = await authorize({ DECKS_EDIT_KEY: SECRET }, req("Bearer not-the-key"), 1_000, log);
    expect(res).toEqual({ ok: false, status: 401, error: "Wrong or missing edit key." });
    expect(log.count(IP, 1_000)).toBe(1);
  });

  it("refuses a key that is a prefix of the secret, or longer than it", async () => {
    const log = new FailureLog();
    for (const key of [SECRET.slice(0, -1), `${SECRET}x`, SECRET.toUpperCase()]) {
      const res = await authorize({ DECKS_EDIT_KEY: SECRET }, req(`Bearer ${key}`), 1_000, log);
      expect(res, key).toMatchObject({ ok: false, status: 401 });
    }
    expect(log.count(IP, 1_000)).toBe(3);
  });

  it("accepts the Bearer scheme in any letter case", async () => {
    const res = await authorize({ DECKS_EDIT_KEY: SECRET }, req(`bearer ${SECRET}`), 1_000, new FailureLog());
    expect(res).toEqual({ ok: true });
  });

  it("trims the key and the secret (a secret set with a trailing newline, a key copied with a space)", async () => {
    const log = new FailureLog();
    expect(await authorize({ DECKS_EDIT_KEY: `${SECRET}\n` }, req(`Bearer ${SECRET} `), 1_000, log)).toEqual({ ok: true });
    expect(await authorize({ DECKS_EDIT_KEY: ` ${SECRET}` }, req(`Bearer   ${SECRET}\t`), 1_000, log)).toEqual({ ok: true });
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req(`Bearer ${SECRET} `), 1_000, log)).toEqual({ ok: true });
    expect(log.count(IP, 1_000)).toBe(0);
  });

  it("locks out an IP after 5 wrong keys, even for the correct key, and leaves other IPs alone", async () => {
    const log = new FailureLog();
    for (let i = 0; i < 5; i++) {
      expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req("Bearer wrong"), 1_000 + i, log)).toMatchObject({ status: 401 });
    }
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req(`Bearer ${SECRET}`), 2_000, log)).toEqual({
      ok: false,
      status: 429,
      error: "Too many wrong keys. Wait a minute and try again.",
    });
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req(`Bearer ${SECRET}`, "203.0.113.10"), 2_000, log)).toEqual({ ok: true });
    // The window slides: a minute after the first failures the same IP may try again.
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req(`Bearer ${SECRET}`), 62_000, log)).toEqual({ ok: true });
  });
});
