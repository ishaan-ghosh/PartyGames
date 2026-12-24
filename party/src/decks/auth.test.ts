import { describe, expect, it } from "vitest";
import { authorize, FailureLog } from "./auth";

const SECRET = "plain-test-decks-key-0123456789";
const IP = "203.0.113.7";

function req(headers: Record<string, string> = {}): Request {
  return new Request("https://party.test/api/decks", { method: "POST", headers });
}
const fromIp = (extra: Record<string, string> = {}) => req({ "CF-Connecting-IP": IP, ...extra });

describe("FailureLog", () => {
  it("counts failures per IP", () => {
    const log = new FailureLog();
    log.record("a", 1_000);
    log.record("a", 2_000);
    log.record("b", 2_000);
    expect(log.count("a", 3_000)).toBe(2);
    expect(log.count("b", 3_000)).toBe(1);
    expect(log.count("c", 3_000)).toBe(0);
  });

  it("slides: a failure leaves the window after 60 seconds", () => {
    const log = new FailureLog();
    log.record("a", 0);
    log.record("a", 30_000);
    expect(log.count("a", 59_999)).toBe(2);
    expect(log.count("a", 60_000)).toBe(1);
    expect(log.count("a", 61_000)).toBe(1);
    expect(log.count("a", 90_000)).toBe(0);
  });

  it("tracks at most 1,000 IPs and drops the oldest", () => {
    const log = new FailureLog();
    for (let i = 0; i < 1000; i++) log.record(`ip-${i}`, 0);
    expect(log.size).toBe(1000);
    log.record("ip-new", 0);
    expect(log.size).toBe(1000);
    expect(log.count("ip-0", 0)).toBe(0);
    expect(log.count("ip-1", 0)).toBe(1);
    expect(log.count("ip-new", 0)).toBe(1);
    // A fresh failure makes an IP the newest, so the next eviction takes ip-2, not ip-1.
    log.record("ip-1", 0);
    log.record("ip-newer", 0);
    expect(log.count("ip-1", 0)).toBe(2);
    expect(log.count("ip-2", 0)).toBe(0);
  });
});

describe("authorize", () => {
  it("fails closed with 503 when the secret is missing, empty or blank", async () => {
    for (const secret of [undefined, "", "   \n"]) {
      const res = await authorize({ DECKS_EDIT_KEY: secret }, fromIp({ Authorization: `Bearer ${SECRET}` }), 0, new FailureLog());
      expect(res).toEqual({ ok: false, status: 503, error: "Deck editing isn't set up." });
    }
  });

  it("fails closed with 503 when the secret is shorter than 24 characters, counted after trimming", async () => {
    const short = "a".repeat(23);
    for (const secret of [short, `${short}\n`, ` ${short} `]) {
      const res = await authorize({ DECKS_EDIT_KEY: secret }, fromIp({ Authorization: `Bearer ${short}` }), 0, new FailureLog());
      expect(res).toMatchObject({ ok: false, status: 503 });
    }
    // 24 characters is enough: the request now reaches the key check and fails there, not with 503.
    const res = await authorize({ DECKS_EDIT_KEY: "a".repeat(24) }, fromIp(), 0, new FailureLog());
    expect(res).toMatchObject({ ok: false, status: 401 });
  });

  it("answers 503 before 429, even from a locked-out IP", async () => {
    const log = new FailureLog();
    for (let i = 0; i < 5; i++) log.record(IP, 0);
    const res = await authorize({}, fromIp(), 1_000, log);
    expect(res).toMatchObject({ ok: false, status: 503 });
  });

  it("refuses a missing Authorization header with 401 and counts it", async () => {
    const log = new FailureLog();
    const res = await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp(), 1_000, log);
    expect(res).toEqual({ ok: false, status: 401, error: "Wrong or missing edit key." });
    expect(log.count(IP, 1_000)).toBe(1);
  });

  it("refuses a header that is not a Bearer token, or has an empty one, with 401 and counts each", async () => {
    const log = new FailureLog();
    for (const value of [`Basic ${SECRET}`, SECRET, "Bearer", "Bearer   ", "Token abc"]) {
      const res = await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp({ Authorization: value }), 1_000, log);
      expect(res, value).toMatchObject({ ok: false, status: 401 });
    }
    expect(log.count(IP, 1_000)).toBe(5);
  });

  it("locks an IP out after 5 failures: 429 even for a correct key, checked before any digest", async () => {
    const log = new FailureLog();
    for (let i = 0; i < 5; i++) log.record(IP, 0);
    const res = await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp({ Authorization: `Bearer ${SECRET}` }), 1_000, log);
    expect(res).toEqual({ ok: false, status: 429, error: "Too many wrong keys. Wait a minute and try again." });
    // A locked-out request is not itself counted again.
    expect(log.count(IP, 1_000)).toBe(5);
  });

  it("locks out through real requests: the sixth try gets 429", async () => {
    const log = new FailureLog();
    for (let i = 0; i < 5; i++) {
      const res = await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp(), 1_000 + i, log);
      expect(res).toMatchObject({ status: 401 });
    }
    const res = await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp(), 2_000, log);
    expect(res).toMatchObject({ ok: false, status: 429 });
  });

  it("stops counting an old failure after 60 seconds", async () => {
    const log = new FailureLog();
    for (let i = 0; i < 5; i++) log.record(IP, 0);
    const res = await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp(), 61_000, log);
    expect(res).toMatchObject({ ok: false, status: 401 });
  });

  it("keeps each IP separate, and files requests with no CF-Connecting-IP under one shared name", async () => {
    const log = new FailureLog();
    for (let i = 0; i < 5; i++) await authorize({ DECKS_EDIT_KEY: SECRET }, req(), 1_000, log);
    expect(log.count("unknown", 1_000)).toBe(5);
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, req(), 1_000, log)).toMatchObject({ status: 429 });
    expect(await authorize({ DECKS_EDIT_KEY: SECRET }, fromIp(), 1_000, log)).toMatchObject({ status: 401 });
  });
});
