import { describe, expect, it } from "vitest";
import { BLANK, countBlanks, utf8Bytes } from "./deck";

describe("blanks", () => {
  it("counts runs of three or more underscores, and nothing shorter", () => {
    expect(countBlanks("Prompt 1 ___.")).toBe(1);
    expect(countBlanks("___ + ______ = Prompt 2.")).toBe(2);
    expect(countBlanks("Prompt __ 3.")).toBe(0);
    expect(countBlanks("Prompt 4.")).toBe(0);
  });

  it("is safe to reuse: the shared global regex keeps no state between calls", () => {
    expect(countBlanks("a ___ b ___")).toBe(2);
    expect(countBlanks("a ___ b ___")).toBe(2);
    expect("x ___ y".replace(BLANK, "_")).toBe("x _ y");
  });
});

describe("utf8Bytes", () => {
  it("counts UTF-8 bytes", () => {
    expect(utf8Bytes("abc")).toBe(3);
    expect(utf8Bytes("é")).toBe(2);
    expect(utf8Bytes("😀")).toBe(4);
  });
});
