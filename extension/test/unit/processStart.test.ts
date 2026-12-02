// Unit tests for telling a chat's own process from a program that got its PID after the chat ended
// (to-do #32). Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { answersMaxAgeMs, fileTime, parseProcStart, powershellStartTimes, StartCheck } from "../../src/processStart.ts";

const hour = 36_000_000_000n; // in FILETIME units (100 ns)
const now = Date.now();
const started = fileTime(now - 3_600_000);

void test("procStart counts only as a string of digits from 2000 to tomorrow", () => {
  assert.equal(parseProcStart(String(started), now), started);
  assert.equal(parseProcStart("134404999982557530", now), 134404999982557530n, "measured 2026-12-02");
  for (const value of [
    undefined,
    Number(started),
    "",
    "12ab",
    " 134404999982557530",
    "1796026401433", // Unix ms
    "1796026401433000000", // Unix ns
    String(fileTime(Date.UTC(1999, 11, 31))),
    String(fileTime(now + 2 * 86_400_000)),
    "999999999999999999999",
  ]) {
    assert.equal(parseProcStart(value, now), undefined, `${String(value)}`);
  }
});

void test("a PID that another program got is left out; anything unclear is kept", async () => {
  const calls: number[][] = [];
  const check = new StartCheck((pids) => {
    calls.push([...pids]);
    return Promise.resolve(new Map([[10, started], [11, started]]));
  });
  const files = [
    { pid: 10, id: "own", procStart: String(started) },
    { pid: 10, id: "rounded", procStart: String(started - 9_000_000n) },
    { pid: 11, id: "reused", procStart: String(started - hour) },
    { pid: 12, id: "unreadable", procStart: String(started) },
    { pid: 13, id: "no-procStart" },
    { pid: 14, id: "unix-ms", procStart: "1796026401433" },
  ];
  const ids = async (list: typeof files) => (await check.ownProcesses(list)).map((file) => file.id);
  assert.deepEqual(await ids(files), ["own", "rounded", "unreadable", "no-procStart", "unix-ms"]);
  assert.deepEqual(calls, [[10, 11, 12]], "one call, each PID once, only files with a usable procStart");

  assert.deepEqual(await ids(files), ["own", "rounded", "unreadable", "no-procStart", "unix-ms"]);
  assert.equal(calls.length, 1, "a refresh with nothing new looks nothing up");

  await ids([...files, { pid: 15, id: "new", procStart: String(started) }]);
  assert.deepEqual(calls[1], [15], "a new file: only its PID");

  await ids([]);
  await ids(files);
  assert.equal(calls.length, 3, "answers for files that are gone are dropped");
});

void test("a lookup that fails keeps every chat and is tried again only after 10 min", async () => {
  let fail = true;
  let calls = 0;
  const check = new StartCheck(() => {
    calls++;
    return fail ? Promise.reject(new Error("no PowerShell")) : Promise.resolve(new Map([[10, started]]));
  });
  const files = [{ pid: 10, procStart: String(started - hour) }];
  assert.equal((await check.ownProcesses(files, now)).length, 1);
  assert.equal((await check.ownProcesses(files, now + answersMaxAgeMs - 1)).length, 1);
  assert.equal(calls, 1);
  fail = false;
  assert.equal((await check.ownProcesses(files, now + answersMaxAgeMs)).length, 0, "the PID is another program's");
  assert.equal(calls, 2);
});

void test(
  "PowerShell reads a process's start time as procStart has it",
  { skip: process.platform !== "win32" && "Windows only" },
  async () => {
    const gone = spawnSync(process.execPath, ["-e", ""]).pid;
    assert.ok(gone);
    const times = await powershellStartTimes([process.pid, gone]);
    const own = times.get(process.pid);
    assert.ok(own !== undefined);
    const offMs = Number(own - fileTime(performance.timeOrigin)) / 10_000;
    assert.ok(Math.abs(offMs) < 5_000, `${offMs} ms from Node's own start`);
    assert.equal(times.has(gone), false, "a PID that exited is left out");
  },
);
