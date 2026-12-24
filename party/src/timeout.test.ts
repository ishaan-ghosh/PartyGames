import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTENT_TIMEOUT_MS, withTimeout } from "./timeout";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("withTimeout", () => {
  it("allows 5 s for content", () => {
    expect(CONTENT_TIMEOUT_MS).toBe(5_000);
  });

  it("passes the value through and clears its timer", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 5_000)).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes a rejection through and clears its timer", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 5_000)).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects once the time is up, and not before", async () => {
    let settled = false;
    const result = withTimeout(new Promise<string>(() => {}), 5_000);
    const assertion = expect(result).rejects.toThrow(/timed out after 5000 ms/i);
    result.catch(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(settled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores a result that arrives after the timeout", async () => {
    let late!: (v: string) => void;
    const slow = new Promise<string>((resolve) => {
      late = resolve;
    });
    const result = withTimeout(slow, 1_000);
    const assertion = expect(result).rejects.toThrow(/timed out/i);
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    late("too late");
    await vi.advanceTimersByTimeAsync(0);
    await expect(result).rejects.toThrow(/timed out/i);
  });
});
