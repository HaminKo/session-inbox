// Unit tests for the GUI test's close limit (to-do #34): a VS Code whose close never finishes is
// killed with its child processes. A node process with a child of its own stands in for VS Code.
// Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { closeWithin } from "../gui/launch.ts";

// A process that starts a child, prints the child's PID, and runs until killed.
async function startTree(): Promise<{ main: ChildProcess; childPid: number }> {
  const script =
    "const c = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']," +
    " { stdio: 'ignore' }); console.log(c.pid); setInterval(() => {}, 1000);";
  const main = spawn(process.execPath, ["-e", script], { stdio: ["ignore", "pipe", "ignore"] });
  const [line] = (await once(main.stdout, "data")) as [Buffer];
  return { main, childPid: Number(line.toString().trim()) };
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

void test("a close that never finishes is cut off at the limit and the process tree is killed", { timeout: 10_000 }, async (t) => {
  const warn = t.mock.method(console, "warn", () => undefined);
  const { main, childPid } = await startTree();
  const exited = once(main, "exit");
  const started = Date.now();
  const closed = await closeWithin(
    { close: () => new Promise<void>(() => undefined), process: () => main, windows: () => [] },
    500,
  );
  assert.equal(closed, false);
  assert.ok(Date.now() - started < 5_000, `took ${Date.now() - started} ms`);
  await exited;
  assert.equal(isRunning(childPid), false, "the child process was killed too");
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /didn't close within 0\.5 s; killed its process tree/);
});

void test("a close in time kills nothing and doesn't warn", { timeout: 10_000 }, async (t) => {
  const warn = t.mock.method(console, "warn", () => undefined);
  const { main, childPid } = await startTree();
  try {
    assert.equal(await closeWithin({ close: () => Promise.resolve(), process: () => main, windows: () => [] }, 500), true);
    assert.equal(isRunning(main.pid!), true);
    assert.equal(warn.mock.callCount(), 0);
  } finally {
    process.kill(childPid);
    main.kill();
  }
});

void test("a close that fails in time still fails", async () => {
  const main = { exitCode: 0, signalCode: null } as unknown as ChildProcess;
  await assert.rejects(
    closeWithin({ close: () => Promise.reject(new Error("closed already")), process: () => main, windows: () => [] }, 500),
    /closed already/,
  );
});
