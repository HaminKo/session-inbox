// Unit tests for the shared session source. Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { setLater } from "../../src/later.ts";
import { SessionSource } from "../../src/sessionSource.ts";
import type { SessionStatus } from "../../src/statusFolder.ts";

let root: string;
let statusDir: string;
let sessionsDir: string;
let source: SessionSource | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
  statusDir = join(root, "status");
  sessionsDir = join(root, "sessions");
  mkdirSync(statusDir);
  mkdirSync(sessionsDir);
});

afterEach(() => {
  source?.dispose();
  rmSync(root, { recursive: true, force: true });
});

function writeStatus(id: string, state: string): void {
  writeFileSync(join(statusDir, `${id}.json`), JSON.stringify({ session_id: id, folder: "demo", state }));
}

function writeSession(id: string, entrypoint?: string): void {
  writeFileSync(join(sessionsDir, `${id}.json`), JSON.stringify({ pid: process.pid, sessionId: id, kind: "interactive", entrypoint }));
}

// Resolves with the first update whose ids (sorted) equal `ids`, or rejects after 3 s.
function waitFor(src: SessionSource, ids: string[]): Promise<readonly SessionStatus[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`never saw ${ids.join(",")}`)), 3_000);
    const sub = src.onChange((statuses) => {
      if (statuses.map((status) => status.session_id).sort().join(",") !== ids.join(",")) return;
      clearTimeout(timer);
      // onChange may call back before it returns; drop the listener on the next tick.
      setImmediate(() => sub.dispose());
      resolve(statuses);
    });
  });
}

void test("reports only sessions whose chat is running, and follows changes", async () => {
  writeStatus("a", "waiting");
  writeStatus("gone", "done");
  writeSession("a");
  writeSession("b");
  source = new SessionSource(statusDir, sessionsDir);
  await waitFor(source, ["a"]);
  writeStatus("b", "working");
  await waitFor(source, ["a", "b"]);
});

void test("a late subscriber gets the last read at once", async () => {
  writeStatus("a", "waiting");
  writeSession("a");
  source = new SessionSource(statusDir, sessionsDir);
  await waitFor(source, ["a"]);
  let got: readonly SessionStatus[] | undefined;
  source.onChange((statuses) => (got = statuses)).dispose();
  assert.deepEqual(
    got?.map((status) => status.session_id),
    ["a"],
  );
});

void test("no updates after dispose", async () => {
  writeSession("a");
  source = new SessionSource(statusDir, sessionsDir);
  await waitFor(source, []);
  let calls = 0;
  source.onChange(() => calls++);
  calls = 0;
  source.dispose();
  writeStatus("a", "waiting");
  await source.refresh();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(calls, 0);
});

void test("a running VS Code chat is open until its status file appears", async () => {
  writeSession("restored", "claude-vscode");
  source = new SessionSource(statusDir, sessionsDir);
  const [open] = await waitFor(source, ["restored"]);
  assert.equal(open?.state, "open");
  writeStatus("restored", "working");
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("never saw working")), 3_000);
    const sub = source?.onChange((statuses) => {
      if (statuses.length !== 1 || statuses[0]?.state !== "working") return;
      clearTimeout(timer);
      setImmediate(() => sub?.dispose());
      resolve();
    });
  });
});

void test("a running chat whose kept status file is hidden is open, not missing", async () => {
  // Kept by SessionEnd when another tab of the chat closed; this process ran all along.
  const ended = "2026-12-02T10:00:00.0000000-05:00";
  writeFileSync(join(statusDir, "two-tabs.json"), JSON.stringify({ session_id: "two-tabs", folder: "demo", state: "done", ended }));
  const session = { pid: process.pid, sessionId: "two-tabs", kind: "interactive", entrypoint: "claude-vscode", startedAt: Date.parse(ended) - 60_000 };
  writeFileSync(join(sessionsDir, "two-tabs.json"), JSON.stringify(session));
  source = new SessionSource(statusDir, sessionsDir);
  const [open] = await waitFor(source, ["two-tabs"]);
  assert.equal(open?.state, "open");
});

// Resolves once an update's first status has `later` equal to `wanted`, or rejects after 3 s.
function laterIs(src: SessionSource, wanted: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`later never became ${String(wanted)}`)), 3_000);
    const sub = src.onChange((statuses) => {
      if ((statuses[0]?.later === true) !== wanted) return;
      clearTimeout(timer);
      setImmediate(() => sub.dispose());
      resolve();
    });
  });
}

void test("a mark in .later flags its done chat, and a newer status ends it", async () => {
  const timestamp = "2026-12-02T04:53:10.1234567+01:00";
  writeFileSync(join(statusDir, "a.json"), JSON.stringify({ session_id: "a", folder: "demo", state: "done", timestamp }));
  writeSession("a");
  source = new SessionSource(statusDir, sessionsDir);
  const [plain] = await waitFor(source, ["a"]);
  assert.equal(plain?.later, undefined);
  const flagged = laterIs(source, true);
  await setLater(statusDir, { session_id: "a", state: "done", timestamp }, true);
  await flagged;
  // A .later that can't be read just now (here: a folder by that name) keeps the last marks.
  rmSync(join(statusDir, ".later"));
  mkdirSync(join(statusDir, ".later"));
  await source.refresh();
  let latest: readonly SessionStatus[] = [];
  source.onChange((statuses) => (latest = statuses)).dispose();
  assert.equal(latest[0]?.later, true);
  // The mark is back in the file; the chat replies again, after it.
  rmSync(join(statusDir, ".later"), { recursive: true });
  await setLater(statusDir, { session_id: "a", state: "done", timestamp }, true);
  const ended = laterIs(source, false);
  const newer = new Date(Date.now() + 1_000).toISOString();
  writeFileSync(join(statusDir, "a.json"), JSON.stringify({ session_id: "a", folder: "demo", state: "done", timestamp: newer }));
  await ended;
});

void test("a mark ended by a newer status leaves the file, so a restart doesn't bring it back", async () => {
  const replied = "2026-12-02T04:53:10.1234567+01:00";
  writeSession("r", "claude-vscode");
  writeFileSync(join(statusDir, "r.json"), JSON.stringify({ session_id: "r", folder: "demo", state: "done", timestamp: replied }));
  await setLater(statusDir, { session_id: "r", state: "done", timestamp: replied }, true);
  source = new SessionSource(statusDir, sessionsDir);
  await laterIs(source, true);
  // Your next message: a newer status. Any window that reads it drops the mark from the file.
  const newer = new Date(Date.now() + 1_000).toISOString();
  writeFileSync(join(statusDir, "r.json"), JSON.stringify({ session_id: "r", folder: "demo", state: "working", timestamp: newer }));
  const end = Date.now() + 3_000;
  while (readFileSync(join(statusDir, ".later"), "utf8") !== "{}") {
    assert.ok(Date.now() < end, "the ended mark was never dropped");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  // The restart deletes the status file: open again, and not later.
  rmSync(join(statusDir, "r.json"));
  await source.refresh();
  let latest: readonly SessionStatus[] = [];
  source.onChange((statuses) => (latest = statuses)).dispose();
  assert.deepEqual(latest.map((status) => [status.state, status.later]), [["open", undefined]]);
});

void test("an open chat (no status file, as after a restart) can be marked for later", async () => {
  writeSession("restored", "claude-vscode");
  source = new SessionSource(statusDir, sessionsDir);
  const [open] = await waitFor(source, ["restored"]);
  assert.equal(open?.state, "open");
  const flagged = laterIs(source, true);
  await setLater(statusDir, { session_id: "restored", state: "open" }, true);
  await flagged;
});
