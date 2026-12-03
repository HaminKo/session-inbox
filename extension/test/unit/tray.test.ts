// The tray script (tray/session-tray.ps1) keeps a PowerShell copy of the status-folder rules. These
// tests run it with -Once on the same temp folders as the TypeScript and compare, so a change to one
// copy that isn't made in the other fails here. Windows only (Windows PowerShell 5.1).
import assert from "node:assert/strict";
import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test, type TestContext } from "node:test";
import { promisify } from "node:util";
import { readCodicons } from "../../src/codicons.ts";
import { projectIcon, statusProjects } from "../../src/projectLook.ts";
import { fileTime, powershellStartTimes } from "../../src/processStart.ts";
import { laterFile, readLater, setLater, withLater } from "../../src/later.ts";
import { parkedTest, sessionFolder, sessionLabel } from "../../src/sessionList.ts";
import {
  backgroundAsWorking,
  backgroundLimitMs,
  countStates,
  onlyLive,
  openSessions,
  readLiveSessions,
  readStatuses,
} from "../../src/statusFolder.ts";
import { secondStopMs, startTray, stopTray, trayFollower, trayLooks, writeTrayLooks, type TrayLooks } from "../../src/tray.ts";
import { markYourTurn } from "../../src/yourTurn.ts";
import { noFontSkip, pinnedFont } from "./pinnedFont.ts";

const script = join(import.meta.dirname, "..", "..", "..", "tray", "session-tray.ps1");
const skip = process.platform !== "win32" && "Windows PowerShell only";

interface TrayResult {
  waiting: number;
  done: number;
  working: number;
  parked: number;
  later: number;
  needsYou: number;
  needs: { session_id: string; state: string; label: string; project_dir: string; icon: string }[];
}

function powershell(args: string[], env: NodeJS.ProcessEnv) {
  return promisify(execFile)("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args], {
    env: { ...process.env, ...env },
    // A tray that doesn't exit (the mutex check failed) would hang the test run.
    timeout: 15_000,
  });
}

async function runOnce(statusDir: string, sessionsDir: string, more: string[] = []): Promise<TrayResult> {
  const { stdout } = await powershell(["-Once", ...more], {
    SESSION_INBOX_STATUS_DIR: statusDir,
    SESSION_INBOX_SESSIONS_DIR: sessionsDir,
  });
  return JSON.parse(stdout) as TrayResult;
}

// What the extension shows for the same folders and the setting `sessionInbox.projects` (`looks`):
// counts, and the ids that need you.
async function extensionView(statusDir: string, sessionsDir: string, looks: unknown) {
  const live = await readLiveSessions(sessionsDir);
  const statuses = withLater(
    backgroundAsWorking(onlyLive(await readStatuses(statusDir), live), live, Date.now()),
    (await readLater(statusDir)) ?? new Map(),
  );
  const isParked = parkedTest(statusProjects(looks));
  const { waiting, done, working, parked, later } = countStates(statuses, isParked);
  const needs = statuses.filter(
    (status) => status.state === "waiting" || (status.state === "done" && !isParked(status) && status.later !== true),
  );
  return { waiting, done, working, parked, later, needsYou: waiting + done, ids: needs.map((status) => status.session_id).sort() };
}

// `looks`: the setting the looks file in `statusDir` was written from, if there is one.
async function assertSameAsExtension(statusDir: string, sessionsDir: string, looks?: unknown) {
  const tray = await runOnce(statusDir, sessionsDir);
  const expected = await extensionView(statusDir, sessionsDir, looks);
  const { waiting, done, working, parked, later, needsYou } = tray;
  assert.deepEqual(
    { waiting, done, working, parked, later, needsYou, ids: tray.needs.map((session) => session.session_id).sort() },
    expected,
  );
  return tray;
}

function folders() {
  const root = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
  const statusDir = join(root, "session-status");
  const sessionsDir = join(root, "sessions");
  mkdirSync(statusDir);
  mkdirSync(sessionsDir);
  return { root, statusDir, sessionsDir };
}

function writeStatus(dir: string, id: string, state: string, more: object = {}): void {
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ session_id: id, folder: `project-${id}`, state, ...more }));
}

// Named by session (or `name`), not pid: here several sessions share this test's pid.
function writeSession(dir: string, pid: number, sessionId: string, more: object = {}, name = sessionId): void {
  writeFileSync(join(dir, `${name}.json`), JSON.stringify({ pid, sessionId, kind: "interactive", ...more }));
}

// A PID that just exited: a child process that ran and finished.
function deadPid(): number {
  const pid = spawnSync(process.execPath, ["-e", ""]).pid;
  assert.ok(pid);
  return pid;
}

// Runs startTray/stopTray (which pass on process.env) with the test's own mutex and folders, so a
// test never closes or stands in for the real tray. spawn copies the environment at once, so
// setting it around the call is safe with the tests running side by side.
function withTestEnv<T>(env: NodeJS.ProcessEnv, run: () => T): T {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    return run();
  } finally {
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

function trayMutex(test: string): string {
  return `Local\\SessionInboxTray${test}-${process.pid}`;
}

function trayEnv(statusDir: string, sessionsDir: string, test: string): NodeJS.ProcessEnv {
  return {
    SESSION_INBOX_STATUS_DIR: statusDir,
    SESSION_INBOX_SESSIONS_DIR: sessionsDir,
    SESSION_INBOX_TRAY_MUTEX: trayMutex(test),
  };
}

// A PowerShell helper that keeps the mutex open for 20 s, as another tray copy would: owning it (a
// running tray), or with `letGo` released but still open (a tray whose process is still ending).
async function holdMutex(mutex: string, letGo = false): Promise<ChildProcess> {
  const release = letGo ? "$m.ReleaseMutex(); " : "";
  const holder = spawn("powershell.exe", [
    "-NoProfile",
    "-Command",
    `$m = New-Object System.Threading.Mutex($true, '${mutex}'); ${release}'held'; Start-Sleep 20`,
  ]);
  await new Promise<void>((resolve, reject) => {
    holder.stdout.once("data", () => resolve());
    holder.once("exit", () => reject(new Error("the mutex holder exited early")));
    holder.once("error", reject);
  });
  return holder;
}

// True if the process exits within `ms`.
function exitsWithin(child: ChildProcess, ms: number): Promise<boolean> {
  if (child.exitCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

void test("the tray's looks: each project's icon as projectIcon() has it, and only the characters used", () => {
  const setting = { "SC-Map-Library": { icon: "library" }, "sc-map-library": { icon: "map" }, plain: { icon: "folder" }, typo: { icon: "Not An Icon" }, other: "x" };
  const chars = new Map([["library", "L"], ["folder", "F"], ["warning", "W"], ["check", "C"], ["unused", "U"]]);
  const looks = trayLooks("c:/font.ttf", chars, setting);
  assert.deepEqual(looks.projects, { "sc-map-library": "library" }, "first spelling wins; the folder needs no entry");
  assert.deepEqual(looks.chars, { folder: "F", warning: "W", check: "C", library: "L" });
  assert.deepEqual(looks.states, { waiting: "warning", done: "check" });
  assert.equal(looks.default, "folder");
  assert.deepEqual(looks.parked, [], "no project has a status");
  const statuses = { PeacefreeWeb: { status: "On hold" }, "slide-out": { status: "  " }, Beta: { status: "Later" }, beta: { icon: "map" } };
  assert.deepEqual(trayLooks("c:/font.ttf", chars, statuses).parked, ["beta", "peacefreeweb"], "lowercase, A-Z, only with a status");
  assert.deepEqual(trayLooks("c:/font.ttf", undefined, setting).chars, {}, "no font: no characters");
  assert.deepEqual(trayLooks("c:/font.ttf", chars, ["library"]).projects, {}, "a malformed setting");
  for (const first of ["folder", "Bad Name"]) {
    const both = { Foo: { icon: first }, foo: { icon: "map" } };
    assert.equal(projectIcon(both, "foo"), "folder");
    assert.deepEqual(trayLooks("c:/font.ttf", chars, both).projects, {}, `a first spelling on the folder (${first}) wins`);
  }
});

void test("the looks file is written into a status folder no hook has made yet", async () => {
  const root = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
  try {
    const dir = join(root, "session-status");
    await writeTrayLooks(dir, trayLooks("c:/font.ttf", undefined, {}));
    assert.deepEqual(readdirSync(dir), [".tray-looks"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// trayFollower with fake processes and fake timers: what it starts and stops, and when (to-do #31).
void suite("following the tray setting", () => {
  // A stand-in for a tray process that exits when told to.
  function fakeProcess() {
    const child = Object.assign(new EventEmitter(), { exitCode: null as number | null, signalCode: null });
    return Object.assign(child as unknown as ChildProcess, {
      exit: () => {
        child.exitCode = 0;
        child.emit("exit", 0, null);
      },
    });
  }

  // `on`: the setting; `stops`: the -Stop processes, in order; `starts`: how many starts. Timers are
  // fake for the test (undone after it), so the second -Stop comes only on `tick`.
  function follower(t: TestContext) {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const state = { on: false, stops: [] as ReturnType<typeof fakeProcess>[], starts: 0 };
    const tray = trayFollower(() => state.on, {
      start: () => {
        state.starts++;
        return fakeProcess();
      },
      stop: () => {
        const stop = fakeProcess();
        state.stops.push(stop);
        return stop;
      },
    });
    return { state, tray };
  }

  // Lets waiting promise callbacks run (setImmediate isn't faked).
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  void test("on: starts at once with no -Stop before it", async (t) => {
    const { state, tray } = follower(t);
    state.on = true;
    await tray.changed();
    assert.deepEqual([state.starts, state.stops.length], [1, 0]);
  });

  void test("off and on again: the tray starts only once the -Stop has exited", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.on = true;
    const started = tray.changed();
    await settle();
    assert.equal(state.starts, 0, "started before the -Stop exited");
    state.stops[0]?.exit();
    await started;
    assert.equal(state.starts, 1);
  });

  void test("a -Stop that never ran doesn't hold up the start", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.on = true;
    const started = tray.changed();
    state.stops[0]?.emit("error", new Error("spawn failed"));
    await started;
    assert.equal(state.starts, 1);
  });

  void test("off, on, off before the -Stop exited: nothing starts", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.on = true;
    const started = tray.changed();
    state.on = false;
    await tray.changed();
    for (const stop of state.stops) stop.exit();
    await started;
    assert.equal(state.starts, 0);
  });

  void test("off, on, off, on: no start until every -Stop has exited", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.on = true;
    const first = tray.changed();
    state.on = false;
    await tray.changed();
    state.on = true;
    const second = tray.changed();
    state.stops[0]?.exit();
    await settle();
    assert.equal(state.starts, 0, "started while the second -Stop still ran");
    state.stops[1]?.exit();
    await Promise.all([first, second]);
    assert.equal(state.starts, 2, "one per 'on': the script keeps one copy");
  });

  void test("off: a second -Stop after 15 s if still off", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    t.mock.timers.tick(secondStopMs - 1);
    assert.equal(state.stops.length, 1, "too early");
    t.mock.timers.tick(1);
    assert.equal(state.stops.length, 2);
  });

  void test("on just after the second -Stop: the start waits for it", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.stops[0]?.exit();
    t.mock.timers.tick(secondStopMs);
    state.on = true;
    const started = tray.changed();
    await settle();
    assert.equal(state.starts, 0, "started before the second -Stop exited");
    state.stops[1]?.exit();
    await started;
    assert.equal(state.starts, 1);
  });

  void test("no second -Stop once it's on again", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.on = true;
    state.stops[0]?.exit();
    await tray.changed();
    t.mock.timers.tick(secondStopMs);
    assert.deepEqual([state.stops.length, state.starts], [1, 1]);
  });

  void test("a closed window sends no second -Stop", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    tray.dispose();
    t.mock.timers.tick(secondStopMs);
    assert.equal(state.stops.length, 1);
  });

  void test("a closed window starts nothing", async (t) => {
    const { state, tray } = follower(t);
    await tray.changed();
    state.on = true;
    const started = tray.changed();
    tray.dispose();
    state.stops[0]?.exit();
    await started;
    assert.equal(state.starts, 0);
  });
});

const font = pinnedFont();

// Each test starts powershell.exe (~0.6 s), so they run side by side.
void suite("tray script", { skip, concurrency: true }, () => {
  void test("counts and lists the same sessions as the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      writeStatus(statusDir, "w", "waiting", { project_dir: "c:/work/project-w" });
      writeStatus(statusDir, "d", "done");
      writeStatus(statusDir, "c", "done", { cwd: "c:\\work\\project-c" });
      writeStatus(statusDir, "sub", "done", { cwd: "c:\\work\\project-sub\\extension" });
      writeStatus(statusDir, "k", "working");
      writeStatus(statusDir, "gone", "waiting");
      writeStatus(statusDir, "bad-state", "sleeping");
      writeStatus(statusDir, "upper", "Waiting");
      writeFileSync(join(statusDir, "half.json"), '{"session_id":"half","sta');
      writeFileSync(join(statusDir, "bom.json"), "\uFEFF" + JSON.stringify({ session_id: "bom", state: "done" }));
      writeFileSync(join(statusDir, "list.json"), JSON.stringify([{ session_id: "list", state: "done" }]));
      writeFileSync(join(statusDir, "number-id.json"), JSON.stringify({ session_id: 5, state: "done" }));
      writeFileSync(join(statusDir, ".reveal"), JSON.stringify({ session_id: "w", project_dir: "x", at: 1 }));
      writeFileSync(join(statusDir, "x.json.1.tmp"), JSON.stringify({ session_id: "x", state: "done" }));
      for (const id of ["w", "d", "c", "sub", "k", "bad-state", "upper", "bom", "list"]) writeSession(sessionsDir, process.pid, id);
      writeSession(sessionsDir, deadPid(), "gone");

      const tray = await assertSameAsExtension(statusDir, sessionsDir);
      assert.equal(tray.needsYou, 4, "one waiting and three done; the leftover is hidden");
      assert.equal(tray.needs[0]?.session_id, "w", "waiting first");
      // Label and the folder a click opens, as the sidebar has them.
      const statuses = await readStatuses(statusDir);
      for (const need of tray.needs) {
        const status = statuses.find((candidate) => candidate.session_id === need.session_id);
        assert.ok(status);
        assert.equal(need.label, sessionLabel(status), `label of ${need.session_id}`);
        assert.equal(need.project_dir, sessionFolder(status) ?? "", `folder of ${need.session_id}`);
      }
      assert.deepEqual(
        tray.needs.map((need) => need.project_dir),
        ["c:/work/project-w", "c:\\work\\project-c", "", ""],
        "project_dir; else cwd while it is the folder itself",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a chat whose PID another program got is hidden, as in the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      const own = (await powershellStartTimes([process.pid])).get(process.pid);
      assert.ok(own !== undefined);
      const procStarts: Record<string, unknown> = {
        own: String(own),
        rounded: String(own + 5_000_000n),
        reused: String(own - 36_000_000_000n),
        missing: undefined,
        number: Number(own),
        "unix-ms": "1796026401433",
        future: String(fileTime(Date.now() + 2 * 86_400_000)),
        letters: "12ab",
      };
      for (const [id, procStart] of Object.entries(procStarts)) {
        writeStatus(statusDir, id, "done");
        writeSession(sessionsDir, process.pid, id, { procStart });
      }
      const tray = await assertSameAsExtension(statusDir, sessionsDir);
      assert.deepEqual(
        tray.needs.map((need) => need.session_id).sort(),
        Object.keys(procStarts).filter((id) => id !== "reused").sort(),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a file SessionEnd kept counts only once its chat restarted after the end, as in the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      const ended = "2026-12-02T10:00:00.1234567-05:00"; // seven decimals: both read it to the ms
      const end = Date.parse(ended);
      writeStatus(statusDir, "plain", "done");
      const starts: Record<string, unknown[]> = {
        restored: [end + 25_000],
        closing: [end - 3_600_000],
        "old-and-new": [end - 60_000, end + 5_000],
        "same-ms": [end],
        "unknown-start": ["10:00"],
        "bad-end": [end + 25_000],
        closed: [],
      };
      for (const id of Object.keys(starts)) writeStatus(statusDir, id, "done", { ended: id === "bad-end" ? "not a time" : ended });
      const unknown = await assertSameAsExtension(statusDir, sessionsDir);
      assert.deepEqual(unknown.needs.map((need) => need.session_id), ["plain"], "no sessions to check against");
      writeSession(sessionsDir, process.pid, "plain", { startedAt: 0 });
      for (const [id, list] of Object.entries(starts)) {
        list.forEach((startedAt, i) => writeSession(sessionsDir, process.pid, id, { startedAt }, `${id}-${i}`));
      }
      const known = await assertSameAsExtension(statusDir, sessionsDir);
      assert.deepEqual(known.needs.map((need) => need.session_id).sort(), ["plain", "restored"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a chat marked as your turn counts as done, with the sidebar's label and folder, as in the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      const project = join(root, "demo-turn");
      writeSession(sessionsDir, process.pid, "turn", { entrypoint: "claude-vscode", cwd: project, startedAt: Date.now() });
      const [open] = openSessions([], await readLiveSessions(sessionsDir));
      assert.ok(open);
      assert.equal(await markYourTurn(statusDir, open), true);
      const tray = await assertSameAsExtension(statusDir, sessionsDir);
      assert.deepEqual(
        tray.needs.map((need) => [need.session_id, need.state, need.label, need.project_dir]),
        [["turn", "done", "demo-turn", project]],
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a reply waiting on its background task counts as working, as in the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      const now = Date.now();
      const reply = new Date(now - 5 * 60_000);
      // The hook's format: local time with an offset and seven decimals.
      const offset = -reply.getTimezoneOffset();
      const sign = offset >= 0 ? "+" : "-";
      const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
      const local = new Date(reply.getTime() + offset * 60_000).toISOString().replace("Z", "");
      const timestamp = `${local}0000${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
      assert.equal(Date.parse(timestamp), reply.getTime());
      const before = reply.getTime() - 60_000;
      const after = reply.getTime() + 60_000;
      const task = { background: 1, timestamp };
      writeStatus(statusDir, "running", "done", task);
      writeStatus(statusDir, "restarted", "done", task);
      writeStatus(statusDir, "two-processes", "done", task);
      writeStatus(statusDir, "unknown-start", "done", task);
      writeStatus(statusDir, "old", "done", { background: 1, timestamp: new Date(now - backgroundLimitMs - 60_000).toISOString() });
      writeStatus(statusDir, "none", "done", { ...task, background: 0 });
      writeStatus(statusDir, "text", "done", { ...task, background: "2" });
      writeStatus(statusDir, "no-time", "done", { background: 1 });
      writeStatus(statusDir, "bad-time", "done", { background: 1, timestamp: "soon" });
      writeStatus(statusDir, "waiting", "waiting", task);
      for (const id of ["running", "old", "none", "text", "no-time", "bad-time", "waiting"]) {
        writeSession(sessionsDir, process.pid, id, { startedAt: before });
      }
      writeSession(sessionsDir, process.pid, "restarted", { startedAt: after });
      writeSession(sessionsDir, process.pid, "two-processes", { startedAt: after });
      writeSession(sessionsDir, process.pid, "two-processes", { startedAt: before }, "two-processes-old");
      writeSession(sessionsDir, process.pid, "unknown-start", { startedAt: "soon" });

      const tray = await assertSameAsExtension(statusDir, sessionsDir);
      assert.deepEqual(
        tray.needs.map((need) => need.session_id).sort(),
        ["bad-time", "no-time", "none", "old", "restarted", "text", "waiting"],
      );
      assert.equal(tray.working, 3, "running, two-processes, unknown-start");
      // No sessions folder: only the time limit applies, so the restarted one counts as working too.
      assert.equal((await assertSameAsExtension(statusDir, join(root, "missing"))).working, 4);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a parked project's done is left out of the count and the menu, as in the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      writeStatus(statusDir, "held-done", "done", { folder: "PeacefreeWeb" });
      writeStatus(statusDir, "held-cwd", "done", { folder: undefined, cwd: "c:\\work\\peacefreeweb" });
      writeStatus(statusDir, "held-waiting", "waiting", { folder: "PeacefreeWeb" });
      writeStatus(statusDir, "held-working", "working", { folder: "PeacefreeWeb" });
      writeStatus(statusDir, "free", "done");
      const setting = { PEACEFREEWEB: { status: "On hold" }, "project-free": { icon: "map" } };
      // A looks file from before parking (no `parked`): nothing is parked.
      const old: Partial<TrayLooks> = trayLooks("c:/missing.ttf", new Map(), setting);
      delete old.parked;
      writeFileSync(join(statusDir, ".tray-looks"), JSON.stringify(old));
      assert.equal((await assertSameAsExtension(statusDir, sessionsDir)).needsYou, 4);
      await writeTrayLooks(statusDir, trayLooks("c:/missing.ttf", new Map(), setting));
      const tray = await assertSameAsExtension(statusDir, sessionsDir, setting);
      assert.deepEqual(
        { done: tray.done, parked: tray.parked, needsYou: tray.needsYou },
        { done: 1, parked: 2, needsYou: 2 },
        "two parked done (one named by cwd); the waiting still counts",
      );
      assert.deepEqual(tray.needs.map((need) => need.session_id), ["held-waiting", "free"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a done marked for later is left out of the count and the menu, as in the extension", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      const marked = "2026-12-02T04:00:00.000Z";
      const before = "2026-12-02T04:53:10.1234567+01:00";
      // The mark's own ms, plus less than 1 ms: both sides compare whole ms, so this is no newer.
      const sameMs = "2026-12-02T05:00:00.0009999+01:00";
      const after = "2026-12-02T05:40:00.0000000+01:00";
      writeStatus(statusDir, "kept", "done", { timestamp: before });
      writeStatus(statusDir, "same-ms", "done", { timestamp: sameMs });
      writeStatus(statusDir, "replied-again", "done", { timestamp: after });
      writeStatus(statusDir, "asks", "waiting", { timestamp: before });
      writeStatus(statusDir, "on-task", "done", { timestamp: new Date().toISOString(), background: 1 });
      writeStatus(statusDir, "held", "done", { folder: "PeacefreeWeb", timestamp: before });
      writeStatus(statusDir, "free", "done", { timestamp: before });
      writeStatus(statusDir, "odd", "done", { timestamp: before });
      writeStatus(statusDir, "fresh", "done", { timestamp: before });
      // Marked by hand, as setLater only marks what the sidebar shows as done or open: a waiting
      // chat, a reply on its background task (shown as working) and one that replied after its mark
      // all count; a mark that isn't a time marks nothing. An id in another case doesn't match: the
      // tray must not ignore case like PowerShell does.
      const marks = {
        kept: marked,
        "same-ms": marked,
        "replied-again": marked,
        asks: marked,
        "on-task": new Date(Date.now() + 1_000).toISOString(),
        held: marked,
        FREE: marked,
        odd: "soon",
      };
      writeFileSync(join(statusDir, laterFile), JSON.stringify(marks));
      const setting = { peacefreeweb: { status: "On hold" } };
      await writeTrayLooks(statusDir, trayLooks("c:/missing.ttf", new Map(), setting));
      const tray = await assertSameAsExtension(statusDir, sessionsDir, setting);
      assert.deepEqual(
        { done: tray.done, working: tray.working, parked: tray.parked, later: tray.later, needsYou: tray.needsYou },
        { done: 4, working: 1, parked: 1, later: 2, needsYou: 5 },
        "two later; a parked project's marked done stays parked",
      );
      assert.deepEqual(tray.needs.map((need) => need.session_id).sort(), ["asks", "free", "fresh", "odd", "replied-again"]);
      // A mark from the sidebar, and a broken file that marks nothing. (Not "free": with "FREE" still
      // there, Windows PowerShell 5.1 can't parse keys that differ only by case and the tray would
      // read no marks. Claude's session ids are lowercase UUIDs.)
      await setLater(statusDir, { session_id: "fresh", state: "done", timestamp: before }, true);
      assert.equal((await assertSameAsExtension(statusDir, sessionsDir, setting)).later, 3);
      writeFileSync(join(statusDir, laterFile), "{");
      assert.equal((await assertSameAsExtension(statusDir, sessionsDir, setting)).later, 0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a sessions folder that can't be trusted hides nothing", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      writeStatus(statusDir, "a", "done");
      writeStatus(statusDir, "b", "waiting");
      assert.equal((await assertSameAsExtension(statusDir, join(root, "missing"))).needsYou, 2, "missing folder");
      assert.equal((await assertSameAsExtension(statusDir, sessionsDir)).needsYou, 2, "empty folder");
      writeSession(sessionsDir, process.pid, "a");
      writeFileSync(join(sessionsDir, "1.json"), JSON.stringify({ processId: 1, id: "renamed-fields" }));
      assert.equal((await assertSameAsExtension(statusDir, sessionsDir)).needsYou, 2, "a file in another format");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("a missing status folder or a single session", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      assert.equal((await assertSameAsExtension(join(root, "missing"), sessionsDir)).needsYou, 0, "missing folder");
      writeStatus(statusDir, "only", "waiting", { folder: undefined, cwd: "c:\\work\\from-cwd\\" });
      const tray = await assertSameAsExtension(statusDir, sessionsDir);
      assert.deepEqual(tray.needs.map((session) => session.label), ["from-cwd"], "a one-item list stays a list; label from cwd");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("each row gets its project's icon, as the sidebar has it", async () => {
    const { root, statusDir, sessionsDir } = folders();
    try {
      const setting = { "Project-A": { icon: "library" }, "project-b": { icon: "game" }, "project-c": { icon: "bad name" } };
      for (const [id, state] of [["a", "done"], ["b", "waiting"], ["c", "done"], ["d", "done"]] as const) writeStatus(statusDir, id, state);
      assert.deepEqual((await runOnce(statusDir, sessionsDir)).needs.map((need) => need.icon), ["folder", "folder", "folder", "folder"], "no looks file");
      await writeTrayLooks(statusDir, trayLooks("c:/missing.ttf", new Map(), setting));
      const tray = await runOnce(statusDir, sessionsDir);
      for (const need of tray.needs) assert.equal(need.icon, projectIcon(setting, need.label), `icon of ${need.label}`);
      assert.deepEqual(tray.needs.map((need) => need.icon), ["game", "library", "folder", "folder"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("row pictures are drawn with the font, and left out without it", { skip: !font && noFontSkip }, async () => {
    const { root, statusDir, sessionsDir } = folders();
    const images = join(root, "images");
    mkdirSync(images);
    try {
      writeStatus(statusDir, "a", "done");
      writeStatus(statusDir, "b", "waiting");
      const chars = await readCodicons(font ?? "");
      await writeTrayLooks(statusDir, trayLooks(join(root, "missing.ttf"), chars, {}));
      assert.equal((await runOnce(statusDir, sessionsDir, ["-RowImages", images])).needsYou, 2);
      assert.deepEqual(readdirSync(images), [], "a missing font: text only");
      await writeTrayLooks(statusDir, trayLooks(font ?? "", chars, {}));
      await runOnce(statusDir, sessionsDir, ["-RowImages", images]);
      assert.deepEqual(readdirSync(images).sort(), ["0.png", "1.png"], "a picture per row");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // The tray shows for 3 s first (its start takes ~1 s), so a tray that quits at once fails.
  void test("exits when its VS Code process ends", async () => {
    const { root, statusDir, sessionsDir } = folders();
    const vsCode = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"]);
    const env = trayEnv(statusDir, sessionsDir, "Pid");
    const tray = withTestEnv(env, () => startTray(script, vsCode.pid ?? 0));
    try {
      assert.equal(await exitsWithin(tray, 3_000), false, "the tray quit while its VS Code still ran");
      vsCode.kill();
      assert.ok(await exitsWithin(tray, 6_000), "the tray outlived its VS Code");
    } finally {
      vsCode.kill();
      tray.kill();
      rmSync(root, { recursive: true, force: true });
    }
  });

  void test("-Stop closes the running tray", async () => {
    const { root, statusDir, sessionsDir } = folders();
    const env = trayEnv(statusDir, sessionsDir, "Stop");
    const tray = withTestEnv(env, () => startTray(script, process.pid));
    try {
      assert.equal(await exitsWithin(tray, 3_000), false, "the tray quit before it was stopped");
      const stop = withTestEnv(env, () => stopTray(script));
      assert.ok(await exitsWithin(stop, 10_000), "-Stop didn't finish");
      assert.equal(stop.exitCode, 0);
      assert.ok(await exitsWithin(tray, 4_000), "the tray kept running after -Stop");
    } finally {
      tray.kill();
      rmSync(root, { recursive: true, force: true });
    }
  });

  // The setting turned off and straight on again: the new copy waits for the stopping one instead
  // of leaving on its mutex.
  void test("a tray started while the old one stops takes over", async () => {
    const { root, statusDir, sessionsDir } = folders();
    const env = trayEnv(statusDir, sessionsDir, "Again");
    const old = withTestEnv(env, () => startTray(script, process.pid));
    let next: ChildProcess | undefined;
    try {
      assert.equal(await exitsWithin(old, 3_000), false, "the first tray quit before it was stopped");
      const stop = withTestEnv(env, () => stopTray(script));
      assert.ok(await exitsWithin(stop, 10_000), "-Stop didn't finish");
      next = withTestEnv(env, () => startTray(script, process.pid));
      assert.ok(await exitsWithin(old, 4_000), "the first tray kept running after -Stop");
      assert.equal(await exitsWithin(next, 4_000), false, "the new tray left instead of taking over");
    } finally {
      old.kill();
      next?.kill();
      rmSync(root, { recursive: true, force: true });
    }
  });

  // The moment the "takes over" test above was flaky on (to-do #30, docs/research/tray.md): the
  // stopping copy has let go of the mutex and closed its stop event, but its process is still
  // ending, so the mutex is still open. The new copy takes over instead of leaving.
  void test("a tray takes over a mutex that was let go but is still open", async () => {
    const { root, statusDir, sessionsDir } = folders();
    const env = trayEnv(statusDir, sessionsDir, "LetGo");
    let holder: ChildProcess | undefined;
    let tray: ChildProcess | undefined;
    try {
      holder = await holdMutex(trayMutex("LetGo"), true);
      tray = withTestEnv(env, () => startTray(script, process.pid));
      assert.equal(await exitsWithin(tray, 3_000), false, "the tray left as if another copy were running");
    } finally {
      tray?.kill();
      holder?.kill();
      rmSync(root, { recursive: true, force: true });
    }
  });

  // A PowerShell helper holds the mutex, as a running tray would; a second tray must exit at once
  // without showing an icon.
  void test("a second copy exits", async () => {
    const mutex = trayMutex("Test");
    const holder = await holdMutex(mutex);
    try {
      const { root, statusDir, sessionsDir } = folders();
      try {
        const started = Date.now();
        await powershell([], {
          SESSION_INBOX_STATUS_DIR: statusDir,
          SESSION_INBOX_SESSIONS_DIR: sessionsDir,
          SESSION_INBOX_TRAY_MUTEX: mutex,
        });
        assert.ok(Date.now() - started < 10_000, "exited without starting the tray");
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    } finally {
      holder.kill();
    }
  });
});
