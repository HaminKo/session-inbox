// Unit tests for marking an open chat as your turn (to-do #36). Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { hasEndedMark, parseLater, withLater } from "../../src/later.ts";
import { sessionLabel } from "../../src/sessionList.ts";
import { countStates, onlyLive, openSessions, readStatuses, type LiveSession, type SessionStatus } from "../../src/statusFolder.ts";
import { canMarkYourTurn, isMarkedYourTurn, markYourTurn, removeYourTurn, yourTurnMessage } from "../../src/yourTurn.ts";

let dir: string;
let project: string;

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
  dir = join(root, "session-status");
  project = join(root, "demo-project");
  mkdirSync(project);
});

afterEach(() => {
  rmSync(join(dir, ".."), { recursive: true, force: true });
});

const clicked = Date.parse("2026-12-03T10:00:00.000Z");

// A running VS Code chat with no status file, shown as open (openSessions).
function openChat(id = "a"): SessionStatus {
  const live: LiveSession[] = [{ pid: 1, sessionId: id, kind: "interactive", entrypoint: "claude-vscode", cwd: project, startedAt: clicked - 60_000 }];
  const [open] = openSessions([], live);
  assert.ok(open);
  return open;
}

function onDisk(id = "a"): Record<string, unknown> {
  return JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as Record<string, unknown>;
}

void test("only an open chat can be marked; only a marked done can be removed", () => {
  assert.equal(canMarkYourTurn(openChat()), true);
  assert.equal(canMarkYourTurn({ ...openChat(), later: true }), true, "marked for later too");
  for (const state of ["done", "waiting", "working"] as const) assert.equal(canMarkYourTurn({ session_id: "a", state }), false, state);
  assert.equal(canMarkYourTurn({ ...openChat(), session_id: "../a" }), false, "an id that isn't a plain name");
  assert.equal(isMarkedYourTurn({ session_id: "a", state: "done", marked: true }), true);
  assert.equal(isMarkedYourTurn({ session_id: "a", state: "done" }), false);
  assert.equal(isMarkedYourTurn({ session_id: "a", state: "working", marked: true }), false);
});

void test("the mark writes the chat's status file as the hook would: done, counted, with the click time", async () => {
  assert.equal(await markYourTurn(dir, openChat(), clicked), true);
  assert.deepEqual(onDisk(), {
    session_id: "a",
    cwd: project,
    project_dir: project,
    folder: "demo-project",
    worktree: false,
    worktree_name: "demo-project",
    state: "done",
    message: yourTurnMessage,
    tool_name: null,
    background: 0,
    timestamp: "2026-12-03T10:00:00.000Z",
    marked: true,
  });
  assert.deepEqual(readdirSync(dir), ["a.json"], "no temp file left");
  const statuses = await readStatuses(dir);
  assert.equal(countStates(statuses).done, 1);
  assert.equal(sessionLabel(statuses[0]), "demo-project", "the same label as the open row");
  // The chat runs, so the file counts and the open row is gone.
  const live: LiveSession[] = [{ pid: 1, sessionId: "a", kind: "interactive", entrypoint: "claude-vscode", cwd: project }];
  const shown = onlyLive(statuses, live);
  assert.deepEqual([shown.length, openSessions(shown, live).length], [1, 0]);
});

void test("a linked worktree (.git is a file) is marked as one, as the hook does", async () => {
  writeFileSync(join(project, ".git"), "gitdir: elsewhere");
  await markYourTurn(dir, openChat(), clicked);
  assert.equal(onDisk().worktree, true);
});

void test("a chat that has a status file already isn't marked, and its file is left as it is", async () => {
  mkdirSync(dir);
  const hooks = JSON.stringify({ session_id: "a", state: "working", timestamp: "2026-12-03T10:00:00.5000000+01:00" });
  writeFileSync(join(dir, "a.json"), hooks);
  assert.equal(await markYourTurn(dir, openChat(), clicked), false);
  assert.equal(readFileSync(join(dir, "a.json"), "utf8"), hooks);
  assert.deepEqual(readdirSync(dir), ["a.json"], "no temp file left");
});

void test("an open chat marked for later counts as done once marked as your turn, and its Later mark has ended", async () => {
  const marks = parseLater(JSON.stringify({ a: new Date(clicked - 1_000).toISOString() }));
  assert.equal(withLater([openChat()], marks)[0]?.later, true);
  await markYourTurn(dir, openChat(), clicked);
  const statuses = withLater(await readStatuses(dir), marks);
  assert.notEqual(statuses[0]?.later, true, "not later: the file is newer than the mark");
  assert.equal(hasEndedMark(statuses, marks), true, "so the first window to read it removes the mark");
});

void test("Remove Your Turn deletes only the file the mark wrote, never one the hook wrote since", async () => {
  await markYourTurn(dir, openChat(), clicked);
  const [marked] = await readStatuses(dir);
  assert.ok(marked);
  assert.equal(await removeYourTurn(dir, marked), true);
  assert.deepEqual(readdirSync(dir), []);
  assert.equal(await removeYourTurn(dir, marked), false, "already gone");
  // The chat wrote its own status since the row was drawn: left alone.
  const hooks = JSON.stringify({ session_id: "a", state: "working", timestamp: "2026-12-03T10:00:00.5000000+01:00" });
  writeFileSync(join(dir, "a.json"), hooks);
  assert.equal(await removeYourTurn(dir, marked), false);
  assert.equal(readFileSync(join(dir, "a.json"), "utf8"), hooks);
  // SessionEnd keeps the mark (with `ended`): still the mark, so it can be removed.
  writeFileSync(join(dir, "a.json"), JSON.stringify({ ...marked, ended: "2026-12-03T11:00:00.0000000+01:00" }));
  assert.equal(await removeYourTurn(dir, marked), true);
  writeFileSync(join(dir, "a.json"), '{"session_id":"a","sta');
  assert.equal(await removeYourTurn(dir, marked), false, "a broken file isn't the mark");
});
