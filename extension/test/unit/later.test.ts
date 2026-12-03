// Unit tests for chats marked for later (to-do #33). Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import {
  canMarkLater,
  hasEndedMark,
  isLater,
  keepWithoutStatusMs,
  laterFile,
  parseLater,
  pruneLater,
  readLater,
  setLater,
  withLater,
} from "../../src/later.ts";
import { countStates, summarize, type SessionStatus } from "../../src/statusFolder.ts";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

// The hook writes local time with 7 decimals; marks are UTC with 3.
const replied = "2026-12-02T04:53:10.1234567+01:00";
const marked = "2026-12-02T04:00:00.000Z";
const markedAt = Date.parse(marked);
const later = "2026-12-02T05:40:00.0000000+01:00";
// What setLater stores for a done chat that replied at `replied`: that time, in whole ms.
const repliedMark = "2026-12-02T03:53:10.123Z";

function status(id: string, state: SessionStatus["state"], timestamp = replied): SessionStatus {
  return { session_id: id, state, folder: "demo", timestamp };
}

const undated: SessionStatus = { session_id: "a", state: "done", folder: "demo" };

function writeStatus(status: SessionStatus): void {
  writeFileSync(join(dir, `${status.session_id}.json`), JSON.stringify(status));
}

function marksOnDisk(): unknown {
  return JSON.parse(readFileSync(join(dir, laterFile), "utf8"));
}

void test("a done is later while its status is no newer than the mark; an open one always; others never", () => {
  const marks = parseLater(JSON.stringify({ a: marked, w: marked }));
  assert.equal(isLater(status("a", "done"), marks), true, "replied before the mark");
  assert.equal(isLater(status("a", "done", "2026-12-02T05:00:00.0000000+01:00"), marks), true, "the same ms");
  assert.equal(isLater(status("a", "done", "2026-12-02T05:00:00.0010000+01:00"), marks), false, "a status after the mark ends it");
  assert.equal(isLater(status("a", "done", later), marks), false);
  assert.equal(isLater(undated, marks), false);
  assert.equal(isLater(status("a", "open", later), marks), true, "open: no status file, so nothing newer");
  assert.equal(isLater(status("w", "waiting"), marks), false, "a waiting chat always counts");
  assert.equal(isLater(status("a", "working"), marks), false, "a reply on a background task shows as working");
  assert.equal(isLater(status("b", "done"), marks), false);
  assert.equal(isLater(status("a", "open"), parseLater(JSON.stringify({ a: "soon" }))), false, "a mark that isn't a time");
});

void test("a missing, broken or odd .later marks nothing", async () => {
  assert.equal((await readLater(dir))?.size, 0, "missing");
  for (const text of ["", "{", "[]", "null", '"a"', "42"]) assert.equal(parseLater(text).size, 0, text);
  // Entries that aren't strings are left out, the rest kept.
  assert.deepEqual([...parseLater(JSON.stringify({ a: marked, b: 5, c: null, d: [marked] }))], [["a", marked]]);
  assert.equal((await readLater(join(dir, "no-such-folder")))?.size, 0);
});

void test("withLater flags the marked statuses and drops a status file's own `later`", () => {
  const marks = new Map([["a", marked]]);
  const plain = status("b", "done");
  const [a, b, c] = withLater([status("a", "done"), plain, { ...status("c", "done"), later: true }], marks);
  assert.equal(a?.later, true);
  assert.equal(b, plain, "an unmarked status is passed on as it is");
  assert.equal(c?.later, false, "a file can't mark itself");
});

void test("a chat marked for later isn't counted, done or open, and the hover says so", () => {
  const marks = new Map([["a", marked], ["o", marked]]);
  const statuses = withLater([status("a", "done"), status("b", "done"), status("c", "waiting"), status("o", "open")], marks);
  const counts = countStates(statuses);
  assert.deepEqual(counts, { waiting: 1, done: 1, working: 0, open: 0, parked: 0, later: 2 });
  const summary = summarize(counts);
  assert.equal(summary.needsYou, 2);
  assert.match(summary.tooltip, /\nDone \(your turn\): 1\nLater \(marked, not counted\): 2\nWorking: 0/);
  // A parked project's done stays parked when it is also marked.
  assert.equal(countStates(statuses, (s) => s.session_id === "a").parked, 1);
  assert.doesNotMatch(summarize(countStates([status("b", "done")])).tooltip, /Later/, "no line while there are none");
});

void test("an open chat, or a done one with a readable timestamp, not marked yet, can be marked", () => {
  assert.equal(canMarkLater(status("a", "done")), true);
  assert.equal(canMarkLater(status("a", "open")), true);
  assert.equal(canMarkLater({ ...status("a", "open"), timestamp: undefined }), true, "open needs no time");
  assert.equal(canMarkLater({ ...status("a", "done"), later: true }), false);
  assert.equal(canMarkLater(undated), false);
  assert.equal(canMarkLater(status("a", "done", "soon")), false);
  for (const state of ["waiting", "working"] as const) assert.equal(canMarkLater(status("a", state)), false, state);
});

void test("setLater marks a done chat with its reply time and an open one with the click time, unmarks, and drops ended marks", async () => {
  const a = status("a", "done");
  const b = status("b", "done");
  writeStatus(a);
  writeStatus(b);
  // Clicked well after the reply: the mark is still the reply's time, so a reply that came in after
  // the row was drawn would be newer and still count.
  await setLater(dir, a, true, markedAt);
  await setLater(dir, b, true, markedAt);
  assert.deepEqual(marksOnDisk(), { a: repliedMark, b: repliedMark });
  assert.equal(readdirSync(dir).filter((name) => name.endsWith(".tmp")).length, 0, "no temp file left");

  // A chat that isn't done or open can't be marked: nothing is written.
  await setLater(dir, status("c", "waiting"), true, markedAt + 1);
  assert.deepEqual(marksOnDisk(), { a: repliedMark, b: repliedMark });

  // b replied again: its mark is dropped on the next write, a's kept.
  writeStatus(status("b", "done", later));
  const o = status("o", "open");
  await setLater(dir, o, true, markedAt + 60_000);
  assert.deepEqual(marksOnDisk(), { a: repliedMark, o: new Date(markedAt + 60_000).toISOString() });

  await setLater(dir, a, false, markedAt + 60_000);
  assert.deepEqual(Object.keys(marksOnDisk() as object), ["o"]);
});

void test("a mark outlasts a restart: kept with no status file for 30 days", async () => {
  // a's file was deleted when VS Code quit; o never had one (an open chat).
  writeFileSync(join(dir, laterFile), JSON.stringify({ a: marked, o: marked }));
  writeStatus(status("b", "done"));
  await setLater(dir, status("b", "done"), true, markedAt + keepWithoutStatusMs - 1);
  assert.deepEqual(Object.keys(marksOnDisk() as object).sort(), ["a", "b", "o"]);
  await setLater(dir, status("b", "done"), false, markedAt + keepWithoutStatusMs);
  assert.deepEqual(marksOnDisk(), {}, "30 days with no status file: gone");
});

void test("a mark is kept while its status file can't be read; a key that isn't an id or a time is dropped", async () => {
  // Mid-replace by a hook: here a file that doesn't parse.
  writeFileSync(join(dir, "a.json"), "{");
  writeFileSync(join(dir, laterFile), JSON.stringify({ a: marked, "../a": marked, n: "soon" }));
  writeStatus(status("b", "done"));
  await setLater(dir, status("b", "done"), true, markedAt);
  assert.deepEqual(marksOnDisk(), { a: marked, b: repliedMark });
});

void test("a newer status ends a mark for good: hasEndedMark sees it, pruneLater drops it, and only then writes", async () => {
  const marks = new Map([["a", marked], ["b", marked]]);
  assert.equal(hasEndedMark([status("a", "done"), status("b", "working", later)], marks), true);
  assert.equal(hasEndedMark([status("a", "done"), status("c", "working", later)], marks), false, "an unmarked chat");
  assert.equal(hasEndedMark([{ session_id: "a", state: "done" }], marks), false, "no timestamp: can't tell");
  // Nothing ended: no write, not even a file.
  await pruneLater(dir, markedAt);
  assert.deepEqual(readdirSync(dir), []);
  writeFileSync(join(dir, laterFile), JSON.stringify({ a: marked, b: marked }));
  writeStatus(status("a", "done"));
  writeStatus(status("b", "working", later));
  await pruneLater(dir, markedAt);
  assert.deepEqual(marksOnDisk(), { a: marked });
  // A restart deletes b's status file: b shows as open, and with its mark gone it isn't later.
  rmSync(join(dir, "b.json"));
  assert.equal(isLater(status("b", "open"), (await readLater(dir)) ?? new Map()), false);
});

void test("marks written at once from one window all land", async () => {
  const chats = ["a", "b", "c", "d"].map((id) => status(id, "done"));
  for (const chat of chats) writeStatus(chat);
  await Promise.all(chats.map((chat) => setLater(dir, chat, true, markedAt)));
  assert.deepEqual(marksOnDisk(), { a: repliedMark, b: repliedMark, c: repliedMark, d: repliedMark });
});

void test("a .later that is there but can't be read is never overwritten", async () => {
  // A folder by that name: reading it fails with something other than "missing".
  mkdirSync(join(dir, laterFile));
  assert.equal(await readLater(dir), undefined);
  writeStatus(status("a", "done"));
  await assert.rejects(setLater(dir, status("a", "done"), true), /can't be read/);
  assert.deepEqual(readdirSync(join(dir, laterFile)), [], "left alone");
});

void test("setLater makes the status folder if no hook has made it yet, and reports a failed write", async () => {
  const fresh = join(dir, "fresh");
  await setLater(fresh, status("a", "done"), true, markedAt);
  assert.deepEqual(JSON.parse(readFileSync(join(fresh, laterFile), "utf8")), { a: repliedMark });
  // A file where the folder should be: the write fails, and the next one still runs.
  const blocked = join(dir, "blocked");
  writeFileSync(blocked, "");
  await assert.rejects(setLater(blocked, status("a", "done"), true));
  writeStatus(status("a", "done"));
  await setLater(dir, status("a", "done"), true, markedAt);
  assert.deepEqual(marksOnDisk(), { a: repliedMark });
});
