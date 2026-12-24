import { describe, expect, it } from "vitest";
import { json, methodNotAllowed, noContent, readCapped, textFile } from "./http";

function post(body: BodyInit | null, headers: Record<string, string> = {}): Request {
  return new Request("https://party.test/api/decks", { method: "POST", body, headers });
}

describe("readCapped", () => {
  it("reads a body as UTF-8 text", async () => {
    expect(await readCapped(post("name: Placeholder é"), 1024)).toBe("name: Placeholder é");
  });

  it("returns an empty string when there is no body", async () => {
    expect(await readCapped(new Request("https://party.test/api/decks", { method: "POST" }), 1024)).toBe("");
  });

  it("accepts a body of exactly the cap and refuses one byte more", async () => {
    expect(await readCapped(post("x".repeat(100)), 100)).toBe("x".repeat(100));
    expect(await readCapped(post("x".repeat(101)), 100)).toBeNull();
  });

  it("counts bytes, not characters", async () => {
    expect(await readCapped(post("é".repeat(50)), 100)).toBe("é".repeat(50));
    expect(await readCapped(post("é".repeat(51)), 100)).toBeNull();
  });

  it("stops reading as soon as the cap is passed", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1000));
        if (pulled >= 1000) controller.close();
      },
    });
    const req = new Request("https://party.test/api/decks", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect(await readCapped(req, 2500)).toBeNull();
    expect(pulled).toBeLessThan(20);
  });

  it("refuses at once when Content-Length already says the body is too big", async () => {
    let pulled = 0;
    // highWaterMark 0: a stream otherwise pulls one chunk by itself, before anyone reads it.
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulled++;
          controller.enqueue(new Uint8Array(10));
        },
      },
      { highWaterMark: 0 },
    );
    const req = new Request("https://party.test/api/decks", {
      method: "POST",
      body: stream,
      headers: { "Content-Length": "5000" },
      duplex: "half",
    } as RequestInit);
    expect(await readCapped(req, 100)).toBeNull();
    expect(pulled).toBe(0);
  });

  it("keeps a BOM so the parser sees the real file", async () => {
    expect(await readCapped(post("﻿name: X"), 1024)).toBe("﻿name: X");
  });
});

describe("response helpers", () => {
  it("json sends application/json with no-store", async () => {
    const res = json({ ok: 1 }, 201);
    expect(res.status).toBe(201);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: 1 });
  });

  it("textFile sends UTF-8 plain text with no-store", async () => {
    const res = textFile("name: X");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).toBe("name: X");
  });

  it("noContent is 204 with no body, and methodNotAllowed is the contract's 405", async () => {
    const empty = noContent();
    expect(empty.status).toBe(204);
    expect(empty.headers.get("Cache-Control")).toBe("no-store");
    expect(await empty.text()).toBe("");
    const bad = methodNotAllowed();
    expect(bad.status).toBe(405);
    expect(await bad.json()).toEqual({ error: "Method not allowed." });
  });
});
