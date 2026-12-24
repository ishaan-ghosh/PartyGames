import { describe, expect, it } from "vitest";
import { sameAnswer } from "./match";

/** Checked both ways round: the order two answers were given in must not matter. */
function same(a: string, b: string) {
  expect(sameAnswer(a, b), `${a} = ${b}`).toBe(true);
  expect(sameAnswer(b, a), `${b} = ${a}`).toBe(true);
}
function different(a: string, b: string) {
  expect(sameAnswer(a, b), `${a} ≠ ${b}`).toBe(false);
  expect(sameAnswer(b, a), `${b} ≠ ${a}`).toBe(false);
}

describe("sameAnswer", () => {
  it("ignores case and punctuation", () => {
    same("Pizza", "pizza");
    same("rock'n'roll!", "ROCK'N'ROLL");
    same("mom's keys", "moms keys");
    same("ice-cream", "ice cream");
    same("T-shirt", "tshirt");
    different("pizza", "pasta");
  });

  it("ignores a leading article, and only a leading one", () => {
    same("a cat", "cat");
    same("An owl", "the owl");
    different("vitamin a", "vitamin");
    different("a", "the"); // nothing left to compare without them
  });

  it("ignores a plural ending", () => {
    same("cat", "cats");
    same("box", "boxes");
    same("cherry", "cherries");
    same("knife", "knives");
    same("leaf", "leaves");
    same("glass", "glasses");
    same("movie", "movies");
    same("tomato", "tomatoes");
    same("cup of tea", "cups of tea");
    same("hot dogs", "a hot dog");
  });

  it("doesn't take a word's own s for a plural", () => {
    different("bus", "bu");
    different("chess", "ches");
    different("bas", "bass");
    same("bus", "buses");
  });

  it("allows one typo in a word of 5 letters or more", () => {
    same("elephant", "elefhant");
    same("elephants", "elephnt");
    same("guitar", "gutar");
    same("peanut butter", "peanut buttter");
    different("elephant", "elfant"); // two typos
  });

  it("allows no typo in a short word", () => {
    different("cat", "car");
    different("bear", "pear");
    different("beard", "bear"); // 5 letters against 4: a different word, not a slip
    // Their plurals have 5 letters, but the words themselves have 4.
    different("boats", "goats");
    different("boat", "goats");
  });

  it("allows no typo in a number", () => {
    different("10001", "10002");
    different("area 51", "area 52");
  });

  it("needs the same number of words, unless only the spacing differs", () => {
    different("orange", "orange juice");
    same("icecream", "ice cream");
  });

  it("compares answers with no letters as they are", () => {
    same("🍕", "🍕");
    different("🍕", "🍔");
    different("🍕", "pizza");
    different("?!", "?");
  });

  it("works in other scripts", () => {
    same("Чай", "чай");
    different("чай", "сок");
    same("Café", "Cafe\u0301"); // composed and decomposed é
  });
});
