// GUI test for the sidebar: the Activity Bar badge, the groups and the row text. Same setup as
// statusbar.gui.ts: temp status and sessions folders, never the real ones.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, test } from "node:test";
import type { Locator } from "playwright-core";
import { Evidence } from "./evidence.ts";
import { launchVsCode, type VsCode } from "./launch.ts";
import { writeSampleSession, writeSampleStatus } from "./samples.ts";
import { activityItem, sideBar, statusItem, treeRow } from "./selectors.ts";
import { waitForQuietTree } from "./treeWatch.ts";

let vscode: VsCode;
let evidence: Evidence;
let statusDir: string;
let sessionsDir: string;

before(async () => {
  statusDir = mkdtempSync(join(tmpdir(), "session-inbox-status-"));
  writeSampleStatus(statusDir, "a", "waiting", { waitedMs: 12 * 60_000, worktree: true });
  writeSampleStatus(statusDir, "b", "done");
  writeSampleStatus(statusDir, "c", "working");
  sessionsDir = mkdtempSync(join(tmpdir(), "session-inbox-sessions-"));
  for (const id of ["a", "b", "c", "d", "e"]) writeSampleSession(sessionsDir, id);
  vscode = await launchVsCode({ SESSION_INBOX_STATUS_DIR: statusDir, SESSION_INBOX_SESSIONS_DIR: sessionsDir });
  evidence = new Evidence(vscode.app, vscode.window);
  await evidence.watch();
  await vscode.window.locator(statusItem).waitFor({ state: "visible", timeout: 20_000 });
});

after(async () => {
  await vscode?.close();
  rmSync(statusDir, { recursive: true, force: true });
  rmSync(sessionsDir, { recursive: true, force: true });
});

beforeEach(async (t) => {
  await evidence.start(t.name);
  await startClean();
});

// A failed test prints its timeline and saves a picture (to-do #38).
let warnedNoPassed = false;
afterEach(async (t) => {
  // In Node 26, not in the pinned @types/node 20.17.
  const { passed } = t as { passed?: boolean };
  if (typeof passed !== "boolean" && !warnedNoPassed) {
    warnedNoPassed = true;
    console.warn("WARNING: this Node has no TestContext.passed, so failed tests save no evidence.");
  }
  if (passed !== false) return;
  const later = join(statusDir, ".later");
  await evidence.report(t.name, "sidebar.gui.ts", [`.later: ${existsSync(later) ? readFileSync(later, "utf8") : "(no file)"}`]);
});

// Each test starts with no menu or quick input open and the tree grouped by state, so a failed test
// can't fail the ones after it (to-do #38).
async function startClean(): Promise<void> {
  const open = vscode.window.locator(".context-view .action-label, .quick-input-widget").filter({ visible: true });
  for (let tries = 0; tries < 3 && (await open.count()) > 0; tries++) {
    evidence.note("press Escape (a menu or quick input was left open)");
    await vscode.window.keyboard.press("Escape");
    await vscode.window.waitForTimeout(200);
  }
  if ((await open.count()) > 0) evidence.note("still open after 3 Escapes");
  if ((await groupButton("Group by state").count()) > 0) {
    await groupBy("state");
  }
}

// Each tree row as "label | description" ("label" alone for a group header or an empty description).
async function rows(): Promise<string[]> {
  const result: string[] = [];
  for (const row of await vscode.window.locator(treeRow).all()) {
    const name = (await row.locator(".label-name").innerText({ timeout: 500 })).trim();
    const description = row.locator(".label-description");
    const text = (await description.count()) > 0 ? (await description.innerText({ timeout: 500 })).trim() : "";
    result.push(text ? `${name} | ${text}` : name);
  }
  return result;
}

// Updates arrive after a file event plus a short debounce; poll until `read` gives `expected`.
async function waitFor<T>(read: () => Promise<T>, expected: T, what: string): Promise<void> {
  const end = Date.now() + 5_000;
  for (;;) {
    // A read can fail when the tree re-renders under it; that counts as "not yet".
    let actual = "(read failed)";
    try {
      const value = await read();
      actual = JSON.stringify(value);
      assert.deepEqual(value, expected);
      return;
    } catch {
      if (Date.now() > end) assert.fail(`${what} was ${actual}, expected ${JSON.stringify(expected)}`);
    }
    await vscode.window.waitForTimeout(100);
  }
}

async function badge(): Promise<string> {
  const content = vscode.window.locator(`${activityItem} .badge-content`);
  return (await content.isVisible()) ? (await content.innerText({ timeout: 500 })).trim() : "";
}

void test("the Activity Bar icon has a badge with the waiting + done count", async () => {
  await waitFor(badge, "2", "badge");
  const label = await vscode.window.locator(activityItem).getAttribute("aria-label");
  assert.equal(label, "Session Inbox - 2 sessions need you");
});

void test("the view lists waiting, done, working, with folder, worktree, age and message", async () => {
  // The badge covers the icon's link, so click the whole entry.
  await vscode.window.locator(activityItem).click();
  await waitFor(
    rows,
    [
      "Waiting (1)",
      "demo-a | worktree · 12 min · Needs permission to use Bash",
      "Done (1)",
      "demo-b | <1 min · Finished",
      "Working (1)",
      "demo-c",
    ],
    "rows",
  );
  const icons: (string | undefined)[] = [];
  for (const icon of await vscode.window.locator(`${treeRow} .custom-view-tree-node-item-icon`).all()) {
    icons.push(/codicon-(warning|check|loading)\b/.exec((await icon.getAttribute("class")) ?? "")?.[1]);
  }
  assert.deepEqual(icons, ["warning", "check", "loading"]);
});

void test("a new status file shows up in its group, oldest first, and in the badge", async () => {
  writeSampleStatus(statusDir, "d", "done", { waitedMs: 80 * 60_000 });
  await waitFor(
    rows,
    [
      "Waiting (1)",
      "demo-a | worktree · 12 min · Needs permission to use Bash",
      "Done (2)",
      "demo-d | 1 h 20 min · Finished",
      "demo-b | <1 min · Finished",
      "Working (1)",
      "demo-c",
    ],
    "rows",
  );
  await waitFor(badge, "3", "badge");
});

void test("a running chat with no status file is listed under Open, collapsed and not counted", async () => {
  writeSampleSession(sessionsDir, "o", { vscode: true });
  const before = [
    "Waiting (1)",
    "demo-a | worktree · 12 min · Needs permission to use Bash",
    "Done (2)",
    "demo-d | 1 h 20 min · Finished",
    "demo-b | <1 min · Finished",
    "Working (1)",
    "demo-c",
  ];
  await waitFor(rows, [...before, "Open (1)"], "rows");
  assert.equal(await badge(), "3");
  await vscode.window.locator(treeRow, { hasText: "Open (1)" }).click();
  await waitFor(rows, [...before, "Open (1)", "demo-o"], "rows");
  const icon = vscode.window.locator(`${treeRow} .custom-view-tree-node-item-icon`).last();
  assert.match((await icon.getAttribute("class")) ?? "", /codicon-circle-outline\b/);
  // Gone again, so the grouping test below sees the same rows as before.
  unlinkSync(join(sessionsDir, "o.json"));
  await waitFor(rows, before, "rows");
});

void test("a reply that ended with a background task running is listed under Working and not counted", async () => {
  writeSampleSession(sessionsDir, "g");
  writeSampleStatus(statusDir, "g", "done", { background: 1 });
  const done = [
    "Waiting (1)",
    "demo-a | worktree · 12 min · Needs permission to use Bash",
    "Done (2)",
    "demo-d | 1 h 20 min · Finished",
    "demo-b | <1 min · Finished",
  ];
  await waitFor(rows, [...done, "Working (2)", "demo-c", "demo-g | background task · Finished"], "rows");
  assert.equal(await badge(), "3");
  // The task ended and Claude's next reply had none running: an ordinary done, counted.
  writeSampleStatus(statusDir, "g", "done");
  await waitFor(rows, [...done.slice(0, 2), "Done (3)", ...done.slice(3), "demo-g | <1 min · Finished", "Working (1)", "demo-c"], "rows");
  await waitFor(badge, "4", "badge");
  // Gone again, so the grouping test below sees the same rows as before.
  unlinkSync(join(statusDir, "g.json"));
  unlinkSync(join(sessionsDir, "g.json"));
  await waitFor(rows, [...done, "Working (1)", "demo-c"], "rows");
});

const projectHeader = `${treeRow}:has(.monaco-tl-twistie.collapsible)`;

// Each project header's icon as "name rgb(...)", top to bottom.
async function headerIcons(): Promise<string[]> {
  const result: string[] = [];
  for (const row of await vscode.window.locator(projectHeader).all()) {
    const icon = row.locator(".custom-view-tree-node-item-icon");
    const name = /codicon-([a-z0-9-]+)/.exec((await icon.getAttribute("class")) ?? "")?.[1] ?? "?";
    // VS Code writes the resolved colour (`color: rgb(...)`); the theme key's name isn't in the page.
    const color = /color: (rgb\([^)]*\))/.exec((await icon.getAttribute("style")) ?? "")?.[1] ?? "none";
    result.push(`${name} ${color}`);
  }
  return result;
}

// The title-bar button; it shows the grouping you'd switch to (by state is the default).
function groupButton(title: string) {
  // VS Code renders it twice (container title and section header), one hidden.
  return vscode.window.locator(`${sideBar} .action-label[aria-label="${title}"]`).filter({ visible: true });
}

// The clicks below are noted for the failure report's timeline. Returns once the button has swapped,
// so the next test's startClean can't find the old one just before it goes (to-do #40).
async function groupBy(by: "project" | "state"): Promise<void> {
  evidence.note(`click "Group by ${by}"`);
  await groupButton(`Group by ${by}`).click();
  await groupButton(`Group by ${by === "state" ? "project" : "state"}`).waitFor({ state: "visible", timeout: 5_000 });
}

// A redraw that lands during a menu click gives the command no row (docs/research/gui-testing.md,
// "Cause of the lost Mark for Later"; since to-do #39 it says so instead of acting). Redraws come
// ~120–350 ms after a change, so a right-click waits until the tree has had no change for `quietMs`
// (at most 5 s).
const quietMs = 400;

// The mouse leaves the tree first: rows can move under it after the last action (a menu item's
// place, a drag's end), and a row's hover then covers the rows below it; Playwright retries a
// covered click without moving the mouse, so the hover never closes (to-do #43).
async function rightClick(row: Locator, what: string): Promise<void> {
  await vscode.window.mouse.move(0, 0);
  const waited = await waitForQuietTree(vscode.window, quietMs);
  const quiet = waited === -2 ? "no tree found" : waited < 0 ? "tree quiet not reached in 5 s" : `tree quiet after ${waited} ms`;
  evidence.note(`right-click ${what} (${quiet})`);
  await row.click({ button: "right" });
}

// An entry of VS Code's own (HTML) context menu, as on Windows by default.
function menuItem(title: string): Locator {
  return vscode.window.locator(`.context-view .action-label[aria-label="${title}"]`);
}

async function clickMenuItem(title: string): Promise<void> {
  evidence.note(`menu click "${title}"`);
  await menuItem(title).click();
}

// Clicks `title` once the menu is open, checking that it doesn't offer `notOffered` too.
async function clickMenuItemWithout(title: string, notOffered: string): Promise<void> {
  await menuItem(title).waitFor({ state: "visible" });
  assert.equal(await menuItem(notOffered).count(), 0, `"${notOffered}" offered next to "${title}"`);
  await clickMenuItem(title);
}

void test("the title-bar button switches between grouping by project and by state", async () => {
  // A second session in demo-a's folder, so one project holds two states.
  writeSampleStatus(statusDir, "e", "working", { project: "a" });
  // Working chats A-Z (to-do #39), though demo-c's last activity is older.
  const byState = [
    "Waiting (1)",
    "demo-a | worktree · 12 min · Needs permission to use Bash",
    "Done (2)",
    "demo-d | 1 h 20 min · Finished",
    "demo-b | <1 min · Finished",
    "Working (2)",
    "demo-a",
    "demo-c",
  ];
  await waitFor(rows, byState, "rows by state");
  await groupBy("project");
  await waitFor(
    rows,
    [
      "demo-a | 1 waiting · 1 working",
      "Waiting | worktree · 12 min · Needs permission to use Bash",
      "Working",
      "demo-b | 1 done",
      "Done | <1 min · Finished",
      "demo-c | 1 working",
      "Working",
      "demo-d | 1 done",
      "Done | 1 h 20 min · Finished",
    ],
    "rows by project",
  );
  // Headers have a folder icon, the one with a waiting session in the warning colour.
  // demo-a has a waiting session, demo-b and demo-d are done, demo-c is working.
  const icons = await headerIcons();
  const [waiting, done, working, done2] = icons;
  assert.match(waiting, /^folder rgb/);
  assert.equal(done, done2);
  assert.equal(new Set([waiting, done, working]).size, 3, `three different colours: ${icons.join(", ")}`);
  await groupBy("state");
  await waitFor(rows, byState, "rows by state again");
});

void test("right-click on a project header sets its icon, which keeps the state colour", async () => {
  await groupBy("project");
  await waitFor(async () => (await headerIcons()).length, 4, "project headers");
  // demo-b and demo-d are both done: same folder, same colour.
  const [, before, , other] = await headerIcons();
  assert.equal(before, other);
  const header = vscode.window.locator(projectHeader).filter({ hasText: "demo-b" });
  await rightClick(header, "demo-b's header");
  await clickMenuItem("Set Icon…");
  const input = vscode.window.locator(".quick-input-widget input");
  evidence.note('type "rocket", Enter');
  await input.fill("rocket");
  await input.press("Enter");
  // Written to the user setting; its change event redraws the header in the same state colour.
  await waitFor(async () => (await headerIcons())[1], before.replace(/^folder/, "rocket"), "demo-b's icon");
  assert.equal((await headerIcons())[3], other);
  await rightClick(header, "demo-b's header");
  await clickMenuItem("Reset Icon");
  await waitFor(async () => (await headerIcons())[1], before, "demo-b's icon after reset");
  await groupBy("state");
});

// To-do #50.
void test("Rename… on a project header shows its own name, sorted A-Z by it, also grouped by state; empty goes back", async () => {
  const savedLooks = () => (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>)["sessionInbox.projects"];
  const rename = (from: string, text: string) => renameHeader(from, "Rename demo-c", text);
  await groupBy("project");
  await waitFor(headerNames, ["demo-a", "demo-b", "demo-c", "demo-d"], "headers A-Z");
  await rename("demo-c", "Alpha");
  await waitFor(headerNames, ["Alpha", "demo-a", "demo-b", "demo-d"], "headers after the rename");
  assert.deepEqual(savedLooks(), { "demo-c": { name: "Alpha" } });
  await groupBy("state");
  await vscode.window.locator(".monaco-list-row .label-name", { hasText: /^Alpha$/ }).first().waitFor();
  await groupBy("project");
  await rename("Alpha", "");
  await waitFor(headerNames, ["demo-a", "demo-b", "demo-c", "demo-d"], "headers after clearing the name");
  assert.deepEqual(savedLooks() ?? {}, {});
  await groupBy("state");
});

// Right-click the header that says `from`, Rename…, wait for the box titled `title`, type `text`, Enter.
async function renameHeader(from: string, title: string, text: string): Promise<void> {
  await rightClick(vscode.window.locator(projectHeader).filter({ hasText: from }), `${from}'s header`);
  await clickMenuItem("Rename…");
  await vscode.window.locator(".quick-input-title").filter({ hasText: title }).waitFor();
  evidence.note(`type "${text}", Enter`);
  const input = vscode.window.locator(".quick-input-widget input");
  await input.fill(text);
  await input.press("Enter");
}

// The project headers' names, top to bottom.
async function headerNames(): Promise<string[]> {
  const names: string[] = [];
  for (const row of await vscode.window.locator(projectHeader).all()) {
    names.push((await row.locator(".label-name").innerText({ timeout: 500 })).trim());
  }
  return names;
}

// A real mouse drag (VS Code's tree uses HTML5 drag events, which Playwright's mouse sends in
// Electron too): press on `from`, move onto `to` in steps, release.
async function drag(from: Locator, to: Locator, what: string): Promise<void> {
  const waited = await waitForQuietTree(vscode.window, quietMs);
  evidence.note(`drag ${what} (tree quiet after ${waited} ms)`);
  const start = await from.boundingBox();
  const end = await to.boundingBox();
  assert.ok(start && end, `both rows on screen for the drag of ${what}`);
  const { mouse } = vscode.window;
  await mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await mouse.down();
  await mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 10 });
  await mouse.up();
}

void test("grouped by project, a header dragged onto another takes its place, for good; Reset Project Order goes back to A-Z", async () => {
  const settings = JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>;
  const savedOrder = () => (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>)["sessionInbox.projectOrder"];
  const header = (name: string) => vscode.window.locator(projectHeader).filter({ hasText: name });
  try {
    await groupBy("project");
    await waitFor(headerNames, ["demo-a", "demo-b", "demo-c", "demo-d"], "headers A-Z");
    // Dragged up: above the target. The whole order seen is saved.
    await drag(header("demo-d"), header("demo-b"), "demo-d onto demo-b");
    await waitFor(headerNames, ["demo-a", "demo-d", "demo-b", "demo-c"], "headers after dragging demo-d up");
    assert.deepEqual(savedOrder(), ["demo-a", "demo-d", "demo-b", "demo-c"]);
    // Dragged down onto a chat row of a project: below that project.
    const doneRow = vscode.window.locator(treeRow).filter({ has: vscode.window.locator(".label-name", { hasText: /^Done$/ }) });
    await drag(header("demo-a"), doneRow.last(), "demo-a onto demo-b's Done row");
    await waitFor(headerNames, ["demo-d", "demo-b", "demo-a", "demo-c"], "headers after dragging demo-a down");
    // The order holds through a switch of grouping.
    await groupBy("state");
    await groupBy("project");
    await waitFor(headerNames, ["demo-d", "demo-b", "demo-a", "demo-c"], "headers after switching back");
    await resetProjectOrder();
    await waitFor(headerNames, ["demo-a", "demo-b", "demo-c", "demo-d"], "headers after the reset");
    assert.equal(savedOrder(), undefined);
  } finally {
    writeFileSync(vscode.settingsFile, JSON.stringify(settings));
  }
  await groupBy("state");
});

// The sidebar's "…" menu, grouped by project: Reset Project Order and Dividers.
async function resetProjectOrder(): Promise<void> {
  await clickTitleMenuItem("Reset Project Order and Dividers");
}

// An item of the sidebar's "…" menu.
async function clickTitleMenuItem(label: string): Promise<void> {
  evidence.note(`click "More Actions...", then "${label}"`);
  await vscode.window.locator(`${sideBar} .action-label[aria-label$="More Actions..."]`).filter({ visible: true }).click();
  await clickMenuItem(label);
}

// The rows at the top level, top to bottom: project headers and dividers (to-do #42), a divider's
// lines left out: `── Work ───…` is "Work", a line row "".
const topRow = `${treeRow}[aria-level="1"]`;
async function topNames(): Promise<string[]> {
  const names: string[] = [];
  for (const row of await vscode.window.locator(topRow).all()) {
    names.push((await row.locator(".label-name").innerText({ timeout: 500 })).replace(/─+/g, "").trim());
  }
  return names;
}

// A row's label colour as drawn: a status's or a divider's colour comes from a file decoration.
function labelColorOf(row: Locator): Promise<string> {
  return row.locator(".label-name").evaluate((element) => {
    // The tests have no DOM types; the page has the function.
    const page = globalThis as unknown as { getComputedStyle(element: unknown): { color: string } };
    return page.getComputedStyle(element).color;
  });
}

void test("grouped by project, a divider added above a project is dragged, takes projects dropped on it, is renamed, coloured, drawn in three rows and removed; the reset removes dividers", async () => {
  const settings = JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>;
  const savedOrder = () => (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>)["sessionInbox.projectOrder"];
  const header = (name: string) => vscode.window.locator(projectHeader).filter({ hasText: name });
  // Its text row: `── Work ───…`, or `Work` alone between its line rows.
  const divider = (text: string) =>
    vscode.window.locator(topRow).filter({ has: vscode.window.locator(".label-name", { hasText: new RegExp(`(^|─ )${text}( ─|$)`) }) });
  const savedStyle = () => (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>)["sessionInbox.dividerStyle"];
  const input = vscode.window.locator(".quick-input-widget input");
  const type = async (title: string, text: string) => {
    await vscode.window.locator(".quick-input-title").filter({ hasText: title }).waitFor();
    evidence.note(`type "${text}", Enter`);
    await input.fill(text);
    await input.press("Enter");
  };
  try {
    await groupBy("project");
    await waitFor(topNames, ["demo-a", "demo-b", "demo-c", "demo-d"], "rows A-Z");
    await rightClick(header("demo-c"), "demo-c's header");
    await clickMenuItem("Add Divider Above…");
    await type("Divider above demo-c", "Later ones");
    await waitFor(topNames, ["demo-a", "demo-b", "Later ones", "demo-c", "demo-d"], "rows with the divider");
    // The whole order shown is saved with it.
    assert.deepEqual(savedOrder(), ["demo-a", "demo-b", { divider: "Later ones" }, "demo-c", "demo-d"]);
    // A project dragged down onto the divider becomes the first under it.
    await drag(header("demo-a"), divider("Later ones"), "demo-a onto the divider");
    await waitFor(topNames, ["demo-b", "Later ones", "demo-a", "demo-c", "demo-d"], "rows after dragging demo-a down");
    // The divider dragged up onto a header takes its place.
    await drag(divider("Later ones"), header("demo-b"), "the divider onto demo-b");
    await waitFor(topNames, ["Later ones", "demo-b", "demo-a", "demo-c", "demo-d"], "rows after dragging the divider up");
    await rightClick(divider("Later ones"), "the divider");
    await clickMenuItem("Rename Divider…");
    await type("Rename divider Later ones", "Work");
    await waitFor(topNames, ["Work", "demo-b", "demo-a", "demo-c", "demo-d"], "rows after the rename");
    // A colour for its text and lines, saved with it.
    const plain = await labelColorOf(divider("Work"));
    await rightClick(divider("Work"), "the divider");
    await clickMenuItem("Set Divider Color…");
    await type("Color for divider Work", "Purple");
    await waitFor(async () => (await labelColorOf(divider("Work"))) !== plain, true, "the divider in its colour");
    const purple = await labelColorOf(divider("Work"));
    assert.deepEqual((savedOrder() as unknown[])[0], { divider: "Work", color: "charts.purple" });
    // Switched by right-click to a line row above and below its text, both in its colour; then back.
    // Each menu offers only the style not in use (the row's contextValue, to-do #43).
    await rightClick(divider("Work"), "the divider");
    await clickMenuItemWithout("Show Dividers with Lines Above and Below", "Show Dividers in One Row");
    await waitFor(topNames, ["", "Work", "", "demo-b", "demo-a", "demo-c", "demo-d"], "rows with lines above and below the divider");
    assert.equal(savedStyle(), "aboveAndBelow");
    assert.deepEqual([await labelColorOf(vscode.window.locator(topRow).nth(0)), await labelColorOf(vscode.window.locator(topRow).nth(2))], [purple, purple]);
    // A line row has the divider's commands too.
    await rightClick(vscode.window.locator(topRow).nth(2), "the divider's line below");
    await clickMenuItemWithout("Show Dividers in One Row", "Show Dividers with Lines Above and Below");
    await waitFor(topNames, ["Work", "demo-b", "demo-a", "demo-c", "demo-d"], "rows with the divider in one row again");
    assert.equal(savedStyle(), undefined);
    await rightClick(header("demo-d"), "demo-d's header");
    await clickMenuItem("Add Divider Above…");
    await type("Divider above demo-d", "Spare");
    await waitFor(topNames, ["Work", "demo-b", "demo-a", "demo-c", "Spare", "demo-d"], "rows with two dividers");
    await rightClick(divider("Work"), "the Work divider");
    await clickMenuItem("Remove Divider");
    await waitFor(topNames, ["demo-b", "demo-a", "demo-c", "Spare", "demo-d"], "rows after removing Work");
    assert.deepEqual(savedOrder(), ["demo-b", "demo-a", "demo-c", { divider: "Spare" }, "demo-d"]);
    // Add Divider… in the "…" menu puts the divider last.
    await clickTitleMenuItem("Add Divider…");
    await type("Add divider", "The end");
    await waitFor(topNames, ["demo-b", "demo-a", "demo-c", "Spare", "demo-d", "The end"], "rows with the divider added last");
    assert.deepEqual(savedOrder(), ["demo-b", "demo-a", "demo-c", { divider: "Spare" }, "demo-d", { divider: "The end" }]);
    await resetProjectOrder();
    await waitFor(topNames, ["demo-a", "demo-b", "demo-c", "demo-d"], "rows after the reset");
    assert.equal(savedOrder(), undefined);
  } finally {
    writeFileSync(vscode.settingsFile, JSON.stringify(settings));
  }
  await groupBy("state");
});

void test("Set Project Status… shows the status after the name, in its colour, parks its done chat and keeps a closed project listed", async () => {
  const settings = JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>;
  const savedProjects = () => (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>)["sessionInbox.projects"];
  const input = vscode.window.locator(".quick-input-widget input");
  // Picks by typing, as the icon test does: the pick's rows can still move when a click lands.
  const choose = async (label: string, title = "Status for demo-b") => {
    await vscode.window.locator(".quick-input-title").filter({ hasText: title }).waitFor();
    evidence.note(`type "${label}", Enter`);
    await input.fill(label);
    await input.press("Enter");
  };
  const demoB = () => vscode.window.locator(treeRow).filter({ hasText: "demo-b" }).first();
  // The label's colour as drawn: the status colour (a decoration), or the theme's text colour.
  const labelColor = () =>
    demoB()
      .locator(".label-name")
      .evaluate((element) => {
        // The tests have no DOM types; the page has the function.
        const page = globalThis as unknown as { getComputedStyle(element: unknown): { color: string } };
        return page.getComputedStyle(element).color;
      });
  // A row and the one below it.
  const pairFrom = async (label: string) => {
    const all = await rows();
    const at = all.indexOf(label);
    return at < 0 ? [] : all.slice(at, at + 2);
  };
  try {
    await groupBy("project");
    const plain = await labelColor();
    await rightClick(demoB(), "demo-b");
    await clickMenuItem("Set Project Status…");
    await choose("On hold");
    await waitFor(() => pairFrom("demo-b · On hold | 1 done"), ["demo-b · On hold | 1 done", "Done | <1 min · Finished"], "demo-b's header");
    // Saved with the preset's colour and the folder a closed project's row opens (the session's start folder).
    assert.deepEqual(savedProjects(), { "demo-b": { status: "On hold", folder: "C:/projects/demo-b", statusColor: "charts.orange" } });
    await waitFor(async () => (await labelColor()) !== plain, true, "demo-b's label in the preset's colour");
    // Parked: its done chat no longer counts (badge and status bar), at once, not at the next read.
    await waitFor(badge, "2", "badge with demo-b parked");
    await waitFor(async () => (await vscode.window.locator(statusItem).innerText()).trim(), "2 waiting", "status bar");
    // A colour of your own on the name and status; the icon keeps the state colour (demo-d is done too).
    const orange = await labelColor();
    const other = (await headerIcons())[3];
    await rightClick(demoB(), "demo-b");
    await clickMenuItem("Set Status Color…");
    await choose("Purple", "Status color for demo-b");
    await waitFor(async () => ![plain, orange].includes(await labelColor()), true, "demo-b's label colour");
    assert.deepEqual(savedProjects(), { "demo-b": { status: "On hold", folder: "C:/projects/demo-b", statusColor: "charts.purple" } });
    // On a coloured row VS Code would swap `folder` for the icon theme's folder; `symbol-folder` looks the same.
    assert.equal((await headerIcons())[1], other.replace(/^folder/, "symbol-folder"));
    // Grouped by state the parked done chat has a group of its own, at the end (no Open or Closed here).
    await groupBy("state");
    await waitFor(async () => (await rows()).slice(-2), ["Parked (1)", "demo-b · On hold | <1 min · Finished"], "the Parked group");
    await groupBy("project");
    // The chat's process ends: the header stays, with a "Closed" row; not counted.
    unlinkSync(join(sessionsDir, "b.json"));
    await waitFor(() => pairFrom("demo-b · On hold"), ["demo-b · On hold", "Closed"], "demo-b when closed");
    await waitFor(badge, "2", "badge");
    // Grouped by state: a "Closed" group at the end, the row in the status colour too.
    await groupBy("state");
    await waitFor(async () => (await rows()).slice(-2), ["Closed (1)", "demo-b · On hold"], "the Closed group");
    assert.notEqual(await labelColor(), plain, "the closed row's colour");
    // Your own text, from the closed row; the input box starts with the current status.
    await rightClick(demoB(), "demo-b");
    await clickMenuItem("Set Project Status…");
    await choose("Type your own");
    await waitFor(() => input.inputValue(), "On hold", "the input box");
    evidence.note("type the own status, Enter");
    await input.fill("Come back later: the login bug");
    await input.press("Enter");
    await waitFor(async () => (await rows()).slice(-2), ["Closed (1)", "demo-b · Come back later: the login bug"], "the new status");
    // Your own text keeps the colour the project has.
    assert.deepEqual(savedProjects(), {
      "demo-b": { status: "Come back later: the login bug", folder: "C:/projects/demo-b", statusColor: "charts.purple" },
    });
    // A preset saved with no colour (before presets had colours) gets its colour when picked again.
    const uncoloured = { "demo-b": { status: "On hold", folder: "C:/projects/demo-b" } };
    writeFileSync(vscode.settingsFile, JSON.stringify({ ...settings, "sessionInbox.projects": uncoloured }));
    await waitFor(async () => (await rows()).slice(-2), ["Closed (1)", "demo-b · On hold"], "the uncoloured preset");
    await rightClick(demoB(), "demo-b");
    await clickMenuItem("Set Project Status…");
    await choose("On hold");
    const coloured = { "demo-b": { ...uncoloured["demo-b"], statusColor: "charts.orange" } };
    await waitFor(() => Promise.resolve(savedProjects()), coloured, "the preset's colour");
    // Clearing removes the status with its folder and colour: the closed project leaves the list.
    await rightClick(demoB(), "demo-b");
    await clickMenuItem("Clear Project Status");
    await waitFor(async () => (await rows()).some((row) => row.startsWith("Closed")), false, "the Closed group");
    assert.deepEqual(savedProjects(), {});
  } finally {
    writeFileSync(vscode.settingsFile, JSON.stringify(settings));
    writeSampleSession(sessionsDir, "b");
  }
  await waitFor(async () => (await rows()).some((row) => row.startsWith("demo-b |")), true, "demo-b back in Done");
});

void test("grouped by project, a project's docs/todo.md gives a Now row that follows the file", async () => {
  const projectDir = mkdtempSync(join(tmpdir(), "session-inbox-project-"));
  // The setting is read live; put back what earlier tests left in it afterwards.
  const settings = JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>;
  const focusFile = join(projectDir, "docs", "todo.md");
  const writeFocus = (now: string) =>
    writeFileSync(focusFile, `# To do

## Where we are
- Now: ${now}
- Next: 7
- Updated: 2026-01-01

## To do
`);
  try {
    mkdirSync(join(focusFile, ".."));
    writeFocus("Step B (the parser)");
    // No setting: docs/todo.md is every project's focus file by default.
    writeSampleSession(sessionsDir, "f");
    writeSampleStatus(statusDir, "f", "done", { projectDir });
    await groupBy("project");
    const lastRows = async () => (await rows()).slice(-3);
    await waitFor(lastRows, ["demo-f | 1 done", "Step B (the parser)", "Done | <1 min · Finished"], "demo-f's rows");
    // The row has the target icon; its hover is checked by hand (docs/archive/18-project-focus.md).
    const focusRow = vscode.window.locator(treeRow).filter({ hasText: "Step B (the parser)" });
    assert.equal(await focusRow.locator(".codicon-target").count(), 1);
    // Re-read with the next update; a hook event (here: the status file rewritten) brings one.
    writeFocus("Step C (the row)");
    writeSampleStatus(statusDir, "f", "done", { projectDir });
    await waitFor(lastRows, ["demo-f | 1 done", "Step C (the row)", "Done | <1 min · Finished"], "demo-f's new focus");
    // `"focus": false` turns the row off (the setting is re-read live).
    const focusOff = { "sessionInbox.projects": { "DEMO-F": { focus: false } } };
    writeFileSync(vscode.settingsFile, JSON.stringify({ ...settings, ...focusOff }));
    await waitFor(async () => (await rows()).slice(-2), ["demo-f | 1 done", "Done | <1 min · Finished"], "demo-f without focus");
    await groupBy("state");
    await waitFor(async () => (await rows())[0], "Waiting (1)", "first row by state");
    assert.ok(!(await rows()).some((row) => row.startsWith("Step C")), "no focus row by state");
  } finally {
    writeFileSync(vscode.settingsFile, JSON.stringify(settings));
    rmSync(join(statusDir, "f.json"), { force: true });
    rmSync(join(sessionsDir, "f.json"), { force: true });
    rmSync(projectDir, { recursive: true, force: true });
  }
});

void test("Mark for Later takes a done chat out of the count until it writes a newer status; Remove from Later puts it back", async () => {
  const demoD = () => vscode.window.locator(treeRow).filter({ hasText: "demo-d" }).first();
  const statusText = async () => (await vscode.window.locator(statusItem).innerText()).trim();
  // Two days old, so the age text can't tick over during the test.
  const waitedMs = 2 * 24 * 60 * 60_000;
  const done = ["Done (2)", "demo-d | 2 d · Finished", "demo-b | <1 min · Finished"];
  const later = ["Later (1)", "demo-d | later · 2 d · Finished"];
  const markLater = async () => {
    await rightClick(demoD(), "demo-d");
    await clickMenuItem("Mark for Later");
    await waitFor(async () => (await rows()).slice(-2), later, "the Later group");
  };
  try {
    writeSampleStatus(statusDir, "d", "done", { waitedMs });
    await waitFor(async () => (await rows()).slice(2, 5), done, "the Done group");
    await waitFor(badge, "3", "badge");
    // Out of the count in the badge and the status bar, still listed: after Working, with a grey clock.
    await markLater();
    await waitFor(badge, "2", "badge with demo-d for later");
    await waitFor(statusText, "2 waiting", "status bar");
    const icon = demoD().locator(".custom-view-tree-node-item-icon");
    assert.match((await icon.getAttribute("class")) ?? "", /codicon-clock\b/);
    // Grouped by project the row says Done and later, and its header isn't green (demo-b's) any more.
    await groupBy("project");
    await waitFor(async () => (await rows()).slice(-2), ["demo-d | 1 later", "Done | later · 2 d · Finished"], "demo-d's rows");
    const [, doneHeader, workingHeader, laterHeader] = await headerIcons();
    assert.notEqual(laterHeader, doneHeader);
    assert.notEqual(laterHeader, workingHeader);
    await groupBy("state");
    // Regrouped before the right-click, or it lands on demo-d's project header.
    await waitFor(async () => (await rows()).slice(-2), later, "the Later group by state");
    // Remove from Later: back in Done and counted.
    await rightClick(demoD(), "demo-d");
    await clickMenuItem("Remove from Later");
    await waitFor(async () => (await rows()).slice(2, 5), done, "the Done group again");
    await waitFor(badge, "3", "badge with demo-d back");
    // Marked again, then the chat writes a newer status (its next reply): counted again by itself.
    await markLater();
    await waitFor(badge, "2", "badge with demo-d for later again");
    writeSampleStatus(statusDir, "d", "done", { waitedMs: 0 });
    await waitFor(async () => (await rows()).slice(2, 5), ["Done (2)", "demo-b | <1 min · Finished", "demo-d | <1 min · Finished"], "the Done group after a newer status");
    await waitFor(badge, "3", "badge after a newer status");
  } finally {
    rmSync(join(statusDir, ".later"), { force: true });
  }
});

void test("an open chat (as after a VS Code restart) can be marked for later, out of the Open group", async () => {
  const demoP = () => vscode.window.locator(treeRow).filter({ hasText: "demo-p" }).first();
  try {
    writeSampleSession(sessionsDir, "p", { vscode: true });
    await waitFor(async () => (await rows()).some((row) => row.startsWith("Open (1)")), true, "the Open group");
    // VS Code may keep the group expanded from an earlier test.
    if (!(await rows()).includes("demo-p")) await vscode.window.locator(treeRow, { hasText: "Open (1)" }).click();
    await waitFor(async () => (await rows()).slice(-2), ["Open (1)", "demo-p"], "demo-p under Open");
    await rightClick(demoP(), "demo-p");
    await clickMenuItem("Mark for Later");
    await waitFor(async () => (await rows()).slice(-2), ["Later (1)", "demo-p | later"], "demo-p under Later");
    assert.equal(await badge(), "3", "open chats count neither way");
    await rightClick(demoP(), "demo-p");
    await clickMenuItem("Remove from Later");
    // The Open group comes back collapsed, as it starts.
    await waitFor(async () => (await rows()).at(-1), "Open (1)", "the Open group back");
    await vscode.window.locator(treeRow, { hasText: "Open (1)" }).click();
    await waitFor(async () => (await rows()).slice(-2), ["Open (1)", "demo-p"], "demo-p back under Open");
  } finally {
    rmSync(join(statusDir, ".later"), { force: true });
    rmSync(join(sessionsDir, "p.json"), { force: true });
  }
});

void test("Mark as Your Turn counts an open chat as done until it writes a status; Remove Your Turn makes it open again", async () => {
  const demoQ = () => vscode.window.locator(treeRow).filter({ hasText: "demo-q" }).first();
  const marked = "demo-q | <1 min · Marked as your turn";
  // Done (3) with demo-q's row in it, and no Open group.
  const asDone = async () => {
    const now = await rows();
    return [now.includes("Done (3)"), now.includes(marked), now.some((row) => row.startsWith("Open"))];
  };
  const markOpen = async () => {
    const openGroup = vscode.window.locator(treeRow, { hasText: "Open (1)" });
    await openGroup.waitFor({ timeout: 5_000 });
    // VS Code may keep the group expanded from an earlier test, and draw its rows a moment later.
    if ((await openGroup.getAttribute("aria-expanded")) !== "true") await openGroup.click();
    await waitFor(async () => (await rows()).slice(-2), ["Open (1)", "demo-q"], "demo-q under Open");
    await rightClick(demoQ(), "demo-q");
    await clickMenuItem("Mark as Your Turn");
    await waitFor(asDone, [true, true, false], "demo-q under Done");
  };
  const file = join(statusDir, "q.json");
  try {
    writeSampleSession(sessionsDir, "q", { vscode: true });
    await markOpen();
    await waitFor(badge, "4", "badge with demo-q");
    assert.equal((JSON.parse(readFileSync(file, "utf8")) as { marked?: unknown }).marked, true);
    // Remove Your Turn: the file the mark wrote is gone, the chat is open again and not counted.
    await rightClick(demoQ(), "demo-q");
    await clickMenuItem("Remove Your Turn");
    await waitFor(badge, "3", "badge without demo-q");
    await waitFor(async () => (await rows()).at(-1), "Open (1)", "the Open group back");
    // Marked again, then the chat writes its own status (your next prompt): the mark is gone.
    await markOpen();
    writeSampleStatus(statusDir, "q", "working");
    await waitFor(async () => (await rows()).includes("Working (2)"), true, "demo-q under Working");
    await waitFor(badge, "3", "badge with demo-q working");
  } finally {
    rmSync(file, { force: true });
    rmSync(join(sessionsDir, "q.json"), { force: true });
  }
});

// To-do #48: a repo subfolder opened in the repo and in a worktree; the folders needn't exist.
void test("same-named folders in two worktrees are two projects, named with the parent folder that differs", async () => {
  const dirs = { w1: "C:/projects/repo/maps/demo-w", w2: "C:/projects/repo-lane-1/maps/demo-w" };
  try {
    for (const [id, projectDir] of Object.entries(dirs)) {
      writeSampleSession(sessionsDir, id);
      writeSampleStatus(statusDir, id, "done", { project: "w", projectDir });
    }
    await groupBy("project");
    const demoW = async () => (await headerNames()).filter((name) => name.startsWith("demo-w"));
    await waitFor(demoW, ["demo-w (repo)", "demo-w (repo-lane-1)"], "demo-w headers");
    await groupBy("state");
    const doneRows = async () => (await rows()).filter((row) => row.startsWith("demo-w"));
    await waitFor(doneRows, ["demo-w (repo) | <1 min · Finished", "demo-w (repo-lane-1) | <1 min · Finished"], "demo-w rows by state");
  } finally {
    for (const id of Object.keys(dirs)) {
      rmSync(join(statusDir, `${id}.json`), { force: true });
      rmSync(join(sessionsDir, `${id}.json`), { force: true });
    }
  }
});

// To-do #50: one copy of same-named folders renamed and dragged on its own.
void test("one of same-named folders gets its own name and is dragged on its own", async () => {
  const settings = JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>;
  const saved = (key: string) => (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, unknown>)[key];
  const dirs = { w1: "C:/projects/repo/maps/demo-w", w2: "C:/projects/repo-lane-1/maps/demo-w" };
  const laneKey = "demo-w|c:/projects/repo-lane-1/maps/demo-w";
  try {
    for (const [id, projectDir] of Object.entries(dirs)) {
      writeSampleSession(sessionsDir, id);
      writeSampleStatus(statusDir, id, "done", { project: "w", projectDir });
    }
    await groupBy("project");
    await waitFor(headerNames, ["demo-a", "demo-b", "demo-c", "demo-d", "demo-w (repo)", "demo-w (repo-lane-1)"], "headers A-Z");
    await renameHeader("demo-w (repo-lane-1)", "Rename demo-w (repo-lane-1)", "Arcade");
    // Only that folder's header changes, with no brackets, and sorts A-Z by its name.
    await waitFor(headerNames, ["Arcade", "demo-a", "demo-b", "demo-c", "demo-d", "demo-w (repo)"], "headers after the rename");
    assert.deepEqual(saved("sessionInbox.projects"), { [laneKey]: { name: "Arcade" } });
    // The other copy dragged onto demo-b moves alone.
    const header = (name: string) => vscode.window.locator(projectHeader).filter({ hasText: name });
    await drag(header("demo-w (repo)"), header("demo-b"), "demo-w (repo) onto demo-b");
    await waitFor(headerNames, ["Arcade", "demo-a", "demo-w (repo)", "demo-b", "demo-c", "demo-d"], "headers after the drag");
    assert.deepEqual(saved("sessionInbox.projectOrder"), [laneKey, "demo-a", "demo-w|c:/projects/repo/maps/demo-w", "demo-b", "demo-c", "demo-d"]);
    await groupBy("state");
    await vscode.window.locator(".monaco-list-row .label-name", { hasText: /^Arcade$/ }).first().waitFor();
  } finally {
    writeFileSync(vscode.settingsFile, JSON.stringify(settings));
    for (const id of Object.keys(dirs)) {
      rmSync(join(statusDir, `${id}.json`), { force: true });
      rmSync(join(sessionsDir, `${id}.json`), { force: true });
    }
  }
});

void test("with no sessions left it shows the welcome text and no badge", async () => {
  for (const id of ["a", "b", "c", "d", "e"]) unlinkSync(join(statusDir, `${id}.json`));
  await waitFor(rows, [], "rows");
  await waitFor(badge, "", "badge");
  const welcome = vscode.window.locator(`${sideBar} .welcome-view-content`);
  assert.equal((await welcome.innerText()).trim(), "No Claude Code sessions running.");
});
