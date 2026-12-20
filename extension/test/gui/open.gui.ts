// GUI test for the clicks: the status bar item shows the sidebar, and a session row focuses the
// window that has its folder open, or opens one. The test window has a temp folder open; another
// temp folder plays a project with no window yet, two more a project with a status and no chat
// (listed as closed): one opened by its row, one by its header, and one more a project found by
// Search Sessions….
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, test } from "node:test";
import { launchVsCode, type VsCode } from "./launch.ts";
import { writeSampleSession, writeSampleStatus } from "./samples.ts";
import { sideBar, statusItem, treeRow } from "./selectors.ts";

let vscode: VsCode;
const temps: string[] = [];
let hereDir: string;
let otherDir: string;
let parkedDir: string;
let headerDir: string;
let foundDir: string;
let statusDir: string;

function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

before(async () => {
  hereDir = temp("session-inbox-here-");
  otherDir = temp("session-inbox-other-");
  foundDir = temp("session-inbox-found-");
  statusDir = temp("session-inbox-status-");
  writeSampleStatus(statusDir, "here", "done", { projectDir: hereDir });
  writeSampleStatus(statusDir, "found", "done", { projectDir: foundDir });
  writeSampleStatus(statusDir, "other", "waiting", { projectDir: otherDir });
  const sessionsDir = temp("session-inbox-sessions-");
  for (const id of ["here", "other", "found"]) writeSampleSession(sessionsDir, id);
  parkedDir = temp("session-inbox-parked-");
  headerDir = temp("session-inbox-header-");
  const onHold = (folder: string) => ({ [basename(folder)]: { status: "On hold", folder } });
  const parked = { "sessionInbox.projects": { ...onHold(parkedDir), ...onHold(headerDir) } };
  const env = { SESSION_INBOX_STATUS_DIR: statusDir, SESSION_INBOX_SESSIONS_DIR: sessionsDir };
  vscode = await launchVsCode(env, hereDir, [], parked);
  await vscode.window.locator(statusItem).waitFor({ state: "visible", timeout: 20_000 });
});

after(async () => {
  await vscode?.close();
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function row(label: string) {
  // `:text-is()` on `.label-name` never matches (measured 2026-11-01, VS Code 1.144); `hasText` does.
  return vscode.window.locator(treeRow).filter({ hasText: label });
}

// Window titles of every VS Code window, read from the main process.
async function titles(): Promise<string[]> {
  // Electron's types aren't installed (the test doesn't depend on electron); the part used here.
  type Electron = { BrowserWindow: { getAllWindows(): { getTitle(): string }[] } };
  return vscode.app.evaluate(({ BrowserWindow }: Electron) => BrowserWindow.getAllWindows().map((w) => w.getTitle()));
}

async function waitForTitles(check: (titles: string[]) => boolean, what: string): Promise<string[]> {
  const end = Date.now() + 15_000;
  for (;;) {
    const now = await titles();
    if (check(now)) return now;
    if (Date.now() > end) assert.fail(`${what}; windows: ${JSON.stringify(now)}`);
    await vscode.window.waitForTimeout(200);
  }
}

void test("a click on the status bar item shows the Sessions view", async () => {
  // The window opens with the Explorer showing, so a visible row means the click switched views.
  await vscode.window.locator(statusItem).click();
  await row("demo-other").waitFor({ state: "visible", timeout: 5_000 });
});

void test("a session whose folder has no window opens it in a new window", async () => {
  await row("demo-other").click();
  await waitForTitles(
    (now) => now.length === 2 && now.some((title) => title.includes(basename(otherDir))),
    "expected a second window for the other folder",
  );
});

void test("a session whose folder already has a window brings it up, no new window", async () => {
  // Both folders are open now: the click on either must not add a window.
  await row("demo-other").click();
  await row("demo-here").click();
  await vscode.window.waitForTimeout(3_000);
  const now = await titles();
  assert.equal(now.length, 2, `windows: ${JSON.stringify(now)}`);
});

void test("Set Status of This Project in the palette lists this window's folder, as closed (no chat of it runs)", async () => {
  await vscode.window.keyboard.press("F1");
  const input = vscode.window.locator(".quick-input-widget input");
  await input.fill(">Session Inbox: Set Status of This Project");
  await vscode.window.locator(".quick-input-list .monaco-list-row").filter({ hasText: "Set Status of This Project" }).first().waitFor();
  await input.press("Enter");
  // Picked by typing (the pick's rows can still move when a click lands), once the pick is up.
  await vscode.window.locator(".quick-input-title").filter({ hasText: `Status for ${basename(hereDir)}` }).waitFor();
  await input.fill("Come back later");
  await input.press("Enter");
  await row(`${basename(hereDir)} · Come back later`).waitFor({ timeout: 5_000 });
  const labels = (await vscode.window.locator(`${treeRow} .label-name`).allInnerTexts()).map((text) => text.trim());
  // A-Z: "session-inbox-header-…", "session-inbox-here-…", "session-inbox-parked-…".
  assert.deepEqual(labels.slice(-4), [
    "Closed (3)",
    `${basename(headerDir)} · On hold`,
    `${basename(hereDir)} · Come back later`,
    `${basename(parkedDir)} · On hold`,
  ]);
});

void test("a closed project's row has its folder and status in the hover; a click opens its folder", async () => {
  const parked = row(`${basename(parkedDir)} · On hold`);
  await parked.hover();
  const hover = vscode.window.locator(".monaco-hover:visible").first();
  await hover.waitFor({ state: "visible", timeout: 5_000 });
  const text = await hover.innerText();
  for (const part of [parkedDir, "On hold"]) assert.ok(text.includes(part), `${part} in ${JSON.stringify(text)}`);
  await vscode.window.mouse.move(0, 0);
  await parked.click();
  await waitForTitles(
    (now) => now.length === 3 && now.some((title) => title.includes(basename(parkedDir))),
    "expected a third window for the closed project's folder",
  );
});

void test("grouped by project, a click on a closed project's name opens its folder; its arrow, a drag and a right-click don't", async () => {
  const groupButton = vscode.window.locator(`${sideBar} .action-label[aria-label="Group by project"]`).filter({ visible: true });
  await groupButton.click();
  const closed = row(`${basename(headerDir)} · On hold`);
  const open = row("demo-here");
  await closed.waitFor({ timeout: 5_000 });
  const expanded = async (header: typeof closed, value: boolean) => {
    await vscode.window.locator(`${treeRow}[aria-expanded="${value}"]`).and(header).waitFor({ timeout: 5_000 });
    // Off the tree, so a hover can't cover the next row.
    await vscode.window.mouse.move(0, 0);
  };
  const arrow = closed.locator(".monaco-tl-twistie");
  await expanded(closed, true);
  await arrow.click();
  await expanded(closed, false);
  await arrow.click();
  await expanded(closed, true);
  // A project with a chat: its name still folds it.
  await open.locator(".label-name").click();
  await expanded(open, false);
  await open.locator(".label-name").click();
  await expanded(open, true);
  // Dragged below the last closed project; the saved order shows the drag arrived.
  await closed.dragTo(row(`${basename(parkedDir)} · On hold`));
  const order = () => {
    try {
      return (JSON.parse(readFileSync(vscode.settingsFile, "utf8")) as Record<string, string[] | undefined>)["sessionInbox.projectOrder"];
    } catch {
      return undefined; // read while VS Code was writing it; the next read gets it
    }
  };
  const end = Date.now() + 5_000;
  while (!order() && Date.now() < end) await vscode.window.waitForTimeout(100);
  const saved = order() ?? [];
  assert.ok(saved.indexOf(basename(headerDir)) > saved.indexOf(basename(parkedDir)), `order: ${JSON.stringify(saved)}`);
  await vscode.window.mouse.move(0, 0);
  await closed.click({ button: "right" });
  await vscode.window.locator('.context-view .action-label[aria-label="Clear Project Status"]').waitFor({ timeout: 5_000 });
  await vscode.window.keyboard.press("Escape");
  // None of that opened a window (the wait is for one that would still be coming).
  await vscode.window.waitForTimeout(3_000);
  const before = await titles();
  assert.equal(before.length, 3, `windows: ${JSON.stringify(before)}`);
  await closed.locator(".label-name").click();
  await waitForTitles(
    (now) => now.length === 4 && now.some((title) => title.includes(basename(headerDir))),
    "expected a fourth window for the closed project's folder",
  );
  await expanded(closed, true);
});

void test("Search Sessions… finds a chat by its project's name; picking it opens its window and asks for its tab", async () => {
  await vscode.window.locator(`${sideBar} .action-label[aria-label="Search Sessions…"]`).filter({ visible: true }).click();
  await vscode.window.locator(".quick-input-title").filter({ hasText: "Search Sessions" }).waitFor({ timeout: 5_000 });
  const input = vscode.window.locator(".quick-input-widget input");
  await input.fill("demo-found");
  // The chat, then its project; picked by Enter (the pick's rows can still move when a click lands).
  const rows = vscode.window.locator(".quick-input-list .monaco-list-row");
  await rows.nth(1).waitFor({ timeout: 5_000 });
  assert.equal(await rows.count(), 2);
  assert.match(await rows.first().innerText(), /demo-found[\s\S]*Done[\s\S]*Finished/);
  assert.match(await rows.nth(1).innerText(), /demo-found[\s\S]*Project · 1 done/);
  await input.press("Enter");
  await waitForTitles(
    (now) => now.length === 5 && now.some((title) => title.includes(basename(foundDir))),
    "expected a fifth window for the found chat's folder",
  );
  // A chat, not its project, was picked: the click hands its tab to the new window (reveal.ts).
  const reveal = JSON.parse(readFileSync(join(statusDir, ".reveal"), "utf8")) as { session_id?: string };
  assert.equal(reveal.session_id, "found");
});
