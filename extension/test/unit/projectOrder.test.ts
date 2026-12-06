// Unit tests for the project order set by dragging headers (to-do #40). Plain Node: `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { movedOrder, orderNames, orderRank } from "../../src/projectOrder.ts";

void test("the setting's names: only non-empty strings, without spaces around them", () => {
  assert.deepEqual(orderNames(["b ", "", "  ", 3, null, " a"]), ["b", "a"]);
  assert.deepEqual(orderNames(undefined), []);
  assert.deepEqual(orderNames({ a: 1 }), []);
});

void test("rank: the place in the list ignoring case, the first spelling winning; others after all", () => {
  const rank = orderRank(["Beta", "alpha", "BETA"]);
  assert.equal(rank("beta"), 0);
  assert.equal(rank("ALPHA"), 1);
  assert.equal(rank("gamma"), 3);
});

void test("a drop takes the target's place: dragged down below it, dragged up above it", () => {
  const shown = ["a", "b", "c", "d"];
  assert.deepEqual(movedOrder([], shown, "a", "c"), ["b", "c", "a", "d"]);
  assert.deepEqual(movedOrder([], shown, "d", "b"), ["a", "d", "b", "c"]);
  // Onto the next one swaps the two, either way.
  assert.deepEqual(movedOrder([], shown, "b", "c"), ["a", "c", "b", "d"]);
  assert.deepEqual(movedOrder([], shown, "c", "b"), ["a", "c", "b", "d"]);
});

void test("on the empty space it goes last; a drop that changes nothing shown gives nothing to write", () => {
  assert.deepEqual(movedOrder([], ["a", "b", "c"], "a", undefined), ["b", "c", "a"]);
  assert.equal(movedOrder([], ["a", "b", "c"], "c", undefined), undefined);
  assert.equal(movedOrder(["a", "b"], ["a", "b"], "b", "b"), undefined);
  assert.equal(movedOrder([], ["a", "b"], "gone", "a"), undefined);
});

void test("projects not listed yet are saved as they were shown, after the listed ones", () => {
  // Shown: the listed c, then a and b A-Z; c dragged onto b.
  assert.deepEqual(movedOrder(["c"], ["c", "a", "b"], "c", "b"), ["a", "b", "c"]);
});

void test("a listed project with no chat running keeps its place among the others", () => {
  const saved = ["a", "hidden", "b", "c"];
  const shown = ["a", "b", "c"];
  assert.deepEqual(movedOrder(saved, shown, "a", "b"), ["hidden", "b", "a", "c"]);
  assert.deepEqual(movedOrder(saved, shown, "c", "a"), ["c", "a", "hidden", "b"]);
  assert.deepEqual(movedOrder(saved, shown, "a", "c"), ["hidden", "b", "c", "a"]);
});

void test("names match ignoring case; each project once, under the list's first spelling", () => {
  assert.deepEqual(movedOrder(["PeacefreeWeb", "peacefreeweb", "Main"], ["peacefreeweb", "main"], "MAIN", "PEACEFREEWEB"), [
    "Main",
    "PeacefreeWeb",
  ]);
});
