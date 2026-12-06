// GUI test: the sidebar redraws only when a row would change (to-do #39), as a redraw during a menu
// click loses the click. A VS Code of its own with only working chats, which show no age, so the
// 30 s tick has nothing to redraw while a check counts. Temp folders, as in statusbar.gui.ts.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { launchVsCode, type VsCode } from "./launch.ts";
import { writeSampleSession, writeSampleStatus } from "./samples.ts";
import { activityItem, statusItem, treeRow } from "./selectors.ts";
import { countTreeChanges, waitForQuietTree } from "./treeWatch.ts";

let vscode: VsCode;
let statusDir: string;
let sessionsDir: string;

// The start of a whole minute ten minutes ago, so every tool call below is in the past and the
// hover's "last activity" time is known.
const minuteStart = Math.floor((Date.now() - 10 * 60_000) / 60_000) * 60_000;

before(async () => {
  statusDir = mkdtempSync(join(tmpdir(), "session-inbox-status-"));
  // Two chats, so a tool call that sorted them by last activity would swap them.
  writeSampleStatus(statusDir, "c", "working", { at: minuteStart });
  writeSampleStatus(statusDir, "d", "working", { at: minuteStart + 1_000 });
  sessionsDir = mkdtempSync(join(tmpdir(), "session-inbox-sessions-"));
  writeSampleSession(sessionsDir, "c");
  writeSampleSession(sessionsDir, "d");
  vscode = await launchVsCode({ SESSION_INBOX_STATUS_DIR: statusDir, SESSION_INBOX_SESSIONS_DIR: sessionsDir });
  await vscode.window.locator(statusItem).waitFor({ state: "visible", timeout: 20_000 });
  await vscode.window.locator(activityItem).click();
  await vscode.window.locator(treeRow, { hasText: "demo-d" }).waitFor({ state: "visible", timeout: 10_000 });
});

after(async () => {
  await vscode?.close();
  rmSync(statusDir, { recursive: true, force: true });
  rmSync(sessionsDir, { recursive: true, force: true });
});

// Writes a chat's next tool call and counts the tree's changes in the 1.5 s after it (a redraw
// comes ~120–350 ms after a write).
async function toolCall(id: string, seconds: number, toolName: string): Promise<number> {
  const counting = countTreeChanges(vscode.window, 1_500);
  writeSampleStatus(statusDir, id, "working", { at: minuteStart + seconds * 1_000, toolName });
  return counting;
}

void test("working chats' tool calls redraw the sidebar only when a hover's minute moves on", async () => {
  assert.ok((await waitForQuietTree(vscode.window, 400)) >= 0, "the tree didn't settle after the start");
  // The same minute: nothing shown changes, and the rows keep their order.
  assert.equal(await toolCall("c", 20, "Read"), 0, "redrawn by a tool call in the same minute");
  assert.equal(await toolCall("d", 40, "Bash"), 0, "redrawn by the other chat's tool call in the same minute");
  // The next minute: "last activity" in the hover changes, so the rows are drawn again.
  assert.ok((await toolCall("c", 80, "Read")) > 0, "not redrawn by a tool call in the next minute");
});
