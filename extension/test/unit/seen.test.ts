// Unit tests for chats marked as seen (to-do #33). Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { canMarkSeen, isSeen, parseSeen, readSeen, seenFile, setSeen, withSeen } from "../../src/seen.ts";
import { countStates, summarize, type SessionStatus } from "../../src/statusFolder.ts";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const replied = "2026-12-02T04:53:10.1234567+01:00";
const later = "2026-12-02T05:40:00.0000000+01:00";

function status(id: string, state: SessionStatus["state"], timestamp = replied): SessionStatus {
  return { session_id: id, state, folder: "demo", timestamp };
}

const undated: SessionStatus = { session_id: "a", state: "done", folder: "demo" };

function writeStatus(status: SessionStatus): void {
  writeFileSync(join(dir, `${status.session_id}.json`), JSON.stringify(status));
}

function marksOnDisk(): unknown {
  return JSON.parse(readFileSync(join(dir, seenFile), "utf8"));
}

void test("a done is seen while its timestamp is the marked one; any other state never", () => {
  const marks = parseSeen(JSON.stringify({ a: replied, w: replied }));
  assert.equal(isSeen(status("a", "done"), marks), true);
  assert.equal(isSeen(status("a", "done", later), marks), false, "a new status ends the mark");
  assert.equal(isSeen(undated, marks), false);
  assert.equal(isSeen(status("w", "waiting"), marks), false, "a waiting chat always counts");
  assert.equal(isSeen(status("a", "working"), marks), false, "a reply on a background task shows as working");
  assert.equal(isSeen(status("b", "done"), marks), false);
});

void test("a missing, broken or odd .seen marks nothing", async () => {
  assert.equal((await readSeen(dir))?.size, 0, "missing");
  for (const text of ["", "{", "[]", "null", '"a"', "42"]) assert.equal(parseSeen(text).size, 0, text);
  // Entries that aren't strings are left out, the rest kept.
  assert.deepEqual([...parseSeen(JSON.stringify({ a: replied, b: 5, c: null, d: [replied] }))], [["a", replied]]);
  assert.equal((await readSeen(join(dir, "no-such-folder")))?.size, 0);
});

void test("withSeen flags the seen statuses and drops a status file's own `seen`", () => {
  const marks = new Map([["a", replied]]);
  const plain = status("b", "done");
  const [a, b, c] = withSeen([status("a", "done"), plain, { ...status("c", "done"), seen: true }], marks);
  assert.equal(a?.seen, true);
  assert.equal(b, plain, "an unmarked status is passed on as it is");
  assert.equal(c?.seen, false, "a file can't mark itself");
});

void test("a seen done isn't counted, and the hover says so", () => {
  const statuses = withSeen([status("a", "done"), status("b", "done"), status("c", "waiting")], new Map([["a", replied]]));
  const counts = countStates(statuses);
  assert.deepEqual(counts, { waiting: 1, done: 1, working: 0, open: 0, parked: 0, seen: 1 });
  const summary = summarize(counts);
  assert.equal(summary.needsYou, 2);
  assert.match(summary.tooltip, /\nDone \(your turn\): 1\nSeen \(done, not counted\): 1\nWorking: 0/);
  // A parked project's done stays parked when it is also seen.
  assert.equal(countStates(statuses, (s) => s.session_id === "a").parked, 1);
  assert.doesNotMatch(summarize(countStates([status("b", "done")])).tooltip, /Seen/, "no line while there are none");
});

void test("only a done chat with a timestamp, not yet seen, can be marked", () => {
  assert.equal(canMarkSeen(status("a", "done")), true);
  assert.equal(canMarkSeen({ ...status("a", "done"), seen: true }), false);
  assert.equal(canMarkSeen(undated), false);
  for (const state of ["waiting", "working", "open"] as const) assert.equal(canMarkSeen(status("a", state)), false, state);
});

void test("setSeen marks, unmarks, and drops marks whose status changed or is gone", async () => {
  const a = status("a", "done");
  const b = status("b", "done");
  writeStatus(a);
  writeStatus(b);
  await setSeen(dir, a, true);
  await setSeen(dir, b, true);
  assert.deepEqual(marksOnDisk(), { a: replied, b: replied });
  assert.equal(readdirSync(dir).filter((name) => name.endsWith(".tmp")).length, 0, "no temp file left");

  // A chat that isn't done can't be marked: nothing is written.
  await setSeen(dir, status("c", "waiting"), true);
  assert.deepEqual(marksOnDisk(), { a: replied, b: replied });

  // b replied again, and a chat that ended is still marked from before: both dropped on the next write.
  writeStatus(status("b", "done", later));
  writeFileSync(join(dir, seenFile), JSON.stringify({ a: replied, b: replied, gone: replied }));
  const c = status("c", "done", later);
  writeStatus(c);
  await setSeen(dir, c, true);
  assert.deepEqual(marksOnDisk(), { a: replied, c: later });

  await setSeen(dir, a, false);
  assert.deepEqual(marksOnDisk(), { c: later });
});

void test("a mark is kept while its status file can't be read; a key that isn't an id is dropped", async () => {
  const a = status("a", "done");
  // Mid-replace by a hook: here a file that doesn't parse.
  writeFileSync(join(dir, "a.json"), "{");
  writeFileSync(join(dir, seenFile), JSON.stringify({ a: replied, "../a": replied }));
  writeStatus(status("b", "done"));
  await setSeen(dir, status("b", "done"), true);
  assert.deepEqual(marksOnDisk(), { a: replied, b: replied });
  writeStatus(a);
  await setSeen(dir, status("b", "done"), false);
  assert.deepEqual(marksOnDisk(), { a: replied });
});

void test("a .seen that is there but can't be read is never overwritten", async () => {
  // A folder by that name: reading it fails with something other than "missing".
  mkdirSync(join(dir, seenFile));
  assert.equal(await readSeen(dir), undefined);
  writeStatus(status("a", "done"));
  await assert.rejects(setSeen(dir, status("a", "done"), true), /can't be read/);
  assert.deepEqual(readdirSync(join(dir, seenFile)), [], "left alone");
});

void test("marks written at once from one window all land", async () => {
  const chats = ["a", "b", "c", "d"].map((id) => status(id, "done"));
  for (const chat of chats) writeStatus(chat);
  await Promise.all(chats.map((chat) => setSeen(dir, chat, true)));
  assert.deepEqual(marksOnDisk(), { a: replied, b: replied, c: replied, d: replied });
});

void test("setSeen makes the status folder if no hook has made it yet, and reports a failed write", async () => {
  const fresh = join(dir, "fresh");
  await setSeen(fresh, status("a", "done"), true);
  assert.deepEqual(JSON.parse(readFileSync(join(fresh, seenFile), "utf8")), { a: replied });
  // A file where the folder should be: the write fails, and the next one still runs.
  const blocked = join(dir, "blocked");
  writeFileSync(blocked, "");
  await assert.rejects(setSeen(blocked, status("a", "done"), true));
  writeStatus(status("a", "done"));
  await setSeen(dir, status("a", "done"), true);
  assert.deepEqual(marksOnDisk(), { a: replied });
});
