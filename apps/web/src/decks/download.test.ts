import { describe, expect, it } from "vitest";
import { downloadName } from "./download";

describe("downloadName", () => {
  it("adds .txt and leaves a plain name alone", () => {
    expect(downloadName("Placeholder Deck")).toBe("Placeholder Deck.txt");
  });

  it("replaces characters that are unsafe in file names", () => {
    expect(downloadName('a/b\\c:d*e?f"g<h>i|j')).toBe("a_b_c_d_e_f_g_h_i_j.txt");
    expect(downloadName("tab\there\nnewline")).toBe("tab here newline.txt");
  });

  it("never returns an empty or dot-only name", () => {
    expect(downloadName("")).toBe("deck.txt");
    expect(downloadName("   ")).toBe("deck.txt");
    expect(downloadName("..")).toBe("_.txt");
    expect(downloadName("...")).toBe("_.txt");
  });

  it("drops trailing dots and spaces, which some systems refuse", () => {
    expect(downloadName("Placeholder Deck. ")).toBe("Placeholder Deck.txt");
    expect(downloadName(`${"x".repeat(59)}. tail`)).toBe(`${"x".repeat(59)}.txt`);
  });

  it("keeps emoji sequences whole (their joiners stay)", () => {
    expect(downloadName("👨‍👩‍👧 Deck")).toBe("👨‍👩‍👧 Deck.txt");
  });

  it("caps the length in code points without splitting an emoji", () => {
    const long = downloadName("😀".repeat(100));
    expect(long).toBe(`${"😀".repeat(60)}.txt`);
    expect(Array.from(downloadName("x".repeat(500))).length).toBe(64);
  });
});
