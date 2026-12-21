// Unit tests for the project order set by dragging headers (to-do #40), with dividers (to-do #42).
// Plain Node: `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  movedOrder,
  orderEntries,
  orderRank,
  placeDividers,
  recoloredDivider,
  renamedDivider,
  withDivider,
  withDividerAtEnd,
  withoutDivider,
  type OrderEntry,
} from "../../src/projectOrder.ts";

void test("the setting's entries: non-empty names and dividers, without spaces around them", () => {
  assert.deepEqual(orderEntries(["b ", "", "  ", 3, null, " a"]), ["b", "a"]);
  assert.deepEqual(orderEntries(["a", { divider: " Work " }, { divider: "" }, { divider: 3 }, { text: "x" }, ["b"]]), [
    "a",
    { divider: "Work" },
  ]);
  // A colour as typed, also one that isn't a theme colour id, so writing the order back keeps it.
  assert.deepEqual(orderEntries([{ divider: "A", color: " charts.red " }, { divider: "B", color: "#ff0000" }, { divider: "C", color: 3 }]), [
    { divider: "A", color: "charts.red" },
    { divider: "B", color: "#ff0000" },
    { divider: "C" },
  ]);
  assert.deepEqual(orderEntries(undefined), []);
  assert.deepEqual(orderEntries({ a: 1 }), []);
});

void test("rank: the place in the list ignoring case, the first spelling winning; others after all", () => {
  const rank = orderRank(["Beta", "alpha", "BETA"]);
  assert.equal(rank("beta"), 0);
  assert.equal(rank("ALPHA"), 1);
  assert.equal(rank("gamma"), 3);
  // A divider takes a place too.
  const withWork = orderRank([{ divider: "Work" }, "beta"]);
  assert.equal(withWork("beta"), 1);
  assert.equal(withWork("work"), 2);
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

// The order seen in the dividers tests: Work over a and b, Personal over c; d not listed. The rows
// of the two dividers: W0 and W1.
const work = (): OrderEntry => ({ divider: "Work" });
const personal = (): OrderEntry => ({ divider: "Personal" });
const saved = (): OrderEntry[] => [work(), "a", "b", personal(), "c"];
const shown = ["a", "b", "c", "d"];
const W0 = { text: "Work", index: 0 };
const W1 = { text: "Personal", index: 1 };

void test("dividers are drawn at their place; projects not listed come after the last one", () => {
  const rows = placeDividers(shown, (name) => name, saved());
  assert.deepEqual(rows, [
    { divider: { text: "Work", index: 0 } },
    { project: "a" },
    { project: "b" },
    { divider: { text: "Personal", index: 1 } },
    { project: "c" },
    { project: "d" },
  ]);
  // A divider with no project shown under it is drawn too; two may say the same.
  assert.deepEqual(placeDividers(["c"], (name) => name, [work(), "a", work(), "c"]), [
    { divider: { text: "Work", index: 0 } },
    { divider: { text: "Work", index: 1 } },
    { project: "c" },
  ]);
});

void test("a project dropped on a divider: dragged down the first under it, dragged up the last above it", () => {
  assert.deepEqual(movedOrder(saved(), shown, "a", W1), [work(), "b", personal(), "a", "c", "d"]);
  assert.deepEqual(movedOrder(saved(), shown, "c", W1), [work(), "a", "b", "c", personal(), "d"]);
});

void test("a divider is dragged like a project: it takes the target's place, or goes last", () => {
  assert.deepEqual(movedOrder(saved(), shown, W1, "a"), [work(), personal(), "a", "b", "c", "d"]);
  assert.deepEqual(movedOrder(saved(), shown, W0, "b"), ["a", "b", work(), personal(), "c", "d"]);
  assert.deepEqual(movedOrder(saved(), shown, W0, W1), ["a", "b", personal(), work(), "c", "d"]);
  assert.deepEqual(movedOrder(saved(), shown, W0, undefined), ["a", "b", personal(), "c", "d", work()]);
  assert.equal(movedOrder(saved(), shown, W1, W1), undefined);
  assert.equal(movedOrder(saved(), shown, { text: "Other", index: 2 }, "a"), undefined);
});

void test("a divider changed since its row was drawn is neither moved nor a place to drop on", () => {
  // Another window removed Work: index 0 is now Personal.
  const changed: OrderEntry[] = ["a", "b", personal(), "c"];
  assert.equal(movedOrder(changed, shown, W0, "c"), undefined);
  assert.equal(movedOrder(changed, shown, "a", W0), undefined);
  assert.equal(movedOrder(changed, shown, W1, "a"), undefined);
});

void test("of two dividers with the same text, the one dragged moves", () => {
  const twice: OrderEntry[] = [work(), "a", work(), "b"];
  assert.deepEqual(movedOrder(twice, ["a", "b"], { text: "Work", index: 1 }, "a"), [work(), work(), "a", "b"]);
  assert.deepEqual(movedOrder(twice, ["a", "b"], W0, undefined), ["a", work(), "b", work()]);
});

void test("a divider added at the end comes after the whole order shown, which is saved with it", () => {
  assert.deepEqual(withDividerAtEnd(saved(), shown, "Later"), [work(), "a", "b", personal(), "c", "d", { divider: "Later" }]);
  assert.deepEqual(withDividerAtEnd([], ["a", "b"], "Work"), ["a", "b", work()]);
  assert.deepEqual(withDividerAtEnd([], [], "Work"), [work()]);
});

void test("a divider is added above a project, the whole order shown saved with it", () => {
  assert.deepEqual(withDivider(saved(), shown, "d", "Later"), [work(), "a", "b", personal(), "c", { divider: "Later" }, "d"]);
  assert.deepEqual(withDivider([], ["a", "b"], "a", "Work"), [work(), "a", "b"]);
  assert.equal(withDivider([], ["a"], "gone", "Work"), undefined);
});

void test("a divider is renamed or removed, the rest kept; not when another window changed it", () => {
  assert.deepEqual(renamedDivider(saved(), W1, "Home"), [work(), "a", "b", { divider: "Home" }, "c"]);
  assert.deepEqual(withoutDivider(saved(), W0), ["a", "b", personal(), "c"]);
  assert.equal(withoutDivider(saved(), { text: "Work", index: 1 }), undefined);
  assert.equal(renamedDivider(saved(), { text: "Work", index: 2 }, "Home"), undefined);
});

void test("a divider gets a colour, which is drawn, kept by a rename and a move, and cleared", () => {
  const colored = recoloredDivider(saved(), W1, "charts.purple");
  assert.deepEqual(colored, [work(), "a", "b", { divider: "Personal", color: "charts.purple" }, "c"]);
  assert.ok(colored);
  assert.deepEqual(placeDividers(["c"], (name) => name, colored)[1], { divider: { text: "Personal", index: 1, color: "charts.purple" } });
  assert.deepEqual(renamedDivider(colored, W1, "Home")?.[3], { divider: "Home", color: "charts.purple" });
  assert.deepEqual(movedOrder(colored, shown, W1, "a")?.[1], { divider: "Personal", color: "charts.purple" });
  assert.deepEqual(recoloredDivider(colored, W1, undefined), saved());
  // A colour that isn't a theme colour id is kept but not drawn.
  const hex: OrderEntry[] = [{ divider: "Work", color: "#ff0000" }, "a"];
  assert.deepEqual(placeDividers(["a"], (name) => name, hex)[0], { divider: { text: "Work", index: 0 } });
  assert.deepEqual(movedOrder(hex, ["a"], W0, undefined)?.[1], { divider: "Work", color: "#ff0000" });
});

// To-do #50: one copy of same-named folders dragged on its own.
void test("a copy (name|folder) dragged moves alone; the other copies keep the place their name gave them", () => {
  const [main, lane] = ["game|c:/work/repo/maps/game", "game|c:/work/repo-lane-1/maps/game"];
  const rank = orderRank(["a", "game", "b"]);
  assert.equal(rank(main), 1);
  assert.equal(rank("GAME|C:/work/repo/maps/game"), 1);
  assert.equal(rank("c"), 3);
  const shown = ["a", main, lane, "b"];
  assert.deepEqual(movedOrder(["a", "game", "b"], shown, lane, "a"), [lane, "a", main, "game", "b"]);
  assert.deepEqual(movedOrder(["a", "game", "b"], shown, lane, main), ["a", lane, main, "game", "b"]);
  // Nothing listed yet: as before, the whole order shown is saved.
  assert.deepEqual(movedOrder([], shown, "b", main), ["a", "b", main, lane]);
});
