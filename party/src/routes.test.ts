import { describe, expect, it } from "vitest";
import { deckRoute, isAllowedPartyPath } from "./routes";

describe("isAllowedPartyPath", () => {
  it("refuses the deck library's party route: it is reached only through /api/decks", () => {
    expect(isAllowedPartyPath("/parties/deck-library/main")).toBe(false);
    expect(isAllowedPartyPath("/parties/deck-library/main/")).toBe(false);
  });

  it("allows room routes named with a room code", () => {
    expect(isAllowedPartyPath("/parties/room/ABCD")).toBe(true);
    expect(isAllowedPartyPath("/parties/room/WXYZ/")).toBe(true);
  });

  it("rejects room routes whose name isn't a room code", () => {
    for (const name of ["abcd", "ABCO", "ABCDE", "ABC", "constructor", "AB%20D", ""]) {
      expect(isAllowedPartyPath(`/parties/room/${name}`), name).toBe(false);
    }
  });

  it("rejects other party namespaces", () => {
    expect(isAllowedPartyPath("/parties/other/ABCD")).toBe(false);
    expect(isAllowedPartyPath("/parties")).toBe(false);
  });

  it("leaves non-party paths alone", () => {
    expect(isAllowedPartyPath("/api/rooms")).toBe(true);
    expect(isAllowedPartyPath("/")).toBe(true);
  });
});

describe("deckRoute", () => {
  it("matches the list route", () => {
    expect(deckRoute("/api/decks")).toEqual({ kind: "list" });
  });

  it("matches a deck id of 1 to 64 letters, digits and dashes", () => {
    expect(deckRoute("/api/decks/a")).toEqual({ kind: "deck", id: "a" });
    expect(deckRoute("/api/decks/3f2b8c1e-9d4a-4b7e-8a1c-0123456789ab")).toEqual({
      kind: "deck",
      id: "3f2b8c1e-9d4a-4b7e-8a1c-0123456789ab",
    });
    const longest = "A1-".repeat(21) + "z";
    expect(longest).toHaveLength(64);
    expect(deckRoute(`/api/decks/${longest}`)).toEqual({ kind: "deck", id: longest });
  });

  it("matches nothing else under /api/decks", () => {
    const paths = [
      "/api/decks/",
      "/api/decks//",
      "/api/decks/a/b",
      "/api/decks/a/",
      "/api/decks/bad!id",
      "/api/decks/bad%20id",
      "/api/decks/bad_id",
      `/api/decks/${"a".repeat(65)}`,
      "/api/decksx",
      "/api/deck",
      "/API/decks",
      "/api/rooms",
      "/",
    ];
    for (const p of paths) expect(deckRoute(p), p).toBeNull();
  });
});
