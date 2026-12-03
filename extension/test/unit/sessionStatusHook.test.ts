// Runs the status-writer hook (hooks/session-status.ps1) on fake payloads, with USERPROFILE pointed
// at a temp folder, and checks the status file it writes. Windows only (Windows PowerShell 5.1).
import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, suite, test } from "node:test";
import { promisify } from "node:util";
import type { SessionStatus } from "../../src/statusFolder.ts";
import { markYourTurn } from "../../src/yourTurn.ts";

const script = join(import.meta.dirname, "..", "..", "..", "hooks", "session-status.ps1");
const skip = process.platform !== "win32" && "Windows PowerShell only";

let home: string;

before(() => {
  home = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
});

after(() => {
  rmSync(home, { recursive: true, force: true });
});

// Pipes `payload` into the hook, with USERPROFILE at `at`, run by the Claude Code `entrypoint` (set
// always: a test run from a VS Code chat's shell would pass on that chat's own; undefined: none).
async function pipeHook(id: string, payload: object, at = home, entrypoint: string | undefined = "claude-vscode"): Promise<void> {
  const env: NodeJS.ProcessEnv = { ...process.env, USERPROFILE: at, CLAUDE_PROJECT_DIR: "C:/projects/demo" };
  if (entrypoint === undefined) delete env.CLAUDE_CODE_ENTRYPOINT;
  else env.CLAUDE_CODE_ENTRYPOINT = entrypoint;
  const run = promisify(execFile)("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], {
    env,
    timeout: 15_000,
  });
  run.child.stdin?.end(JSON.stringify({ session_id: id, cwd: "C:\\projects\\demo", ...payload }));
  await run;
}

function statusPath(id: string, at = home): string {
  return join(at, ".claude", "session-status", `${id}.json`);
}

// Pipes `payload` into the hook and returns the status file it wrote for `id`.
async function runHook(id: string, payload: object, at = home): Promise<Record<string, unknown>> {
  await pipeHook(id, payload, at);
  return JSON.parse(readFileSync(statusPath(id, at), "utf8")) as Record<string, unknown>;
}

// Opens the existing status file of `id` the way that blocks the hook's swap (reading, without
// letting it be deleted; with `share` "None", not even read) and resolves once it is held. With
// `untilSwap`, it lets go 50 ms after the hook's temp file for `id` appears, so the hook's first swap
// fails and a later one works; without, it holds on until killed.
async function holdOpen(id: string, untilSwap: boolean, share: "Read" | "None" = "Read"): Promise<ChildProcess> {
  const dir = join(home, ".claude", "session-status");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ session_id: id, state: "working" }));
  const wait = untilSwap
    ? `while (-not [IO.Directory]::GetFiles($d, '${id}.json.*.tmp')) { Start-Sleep -Milliseconds 5 }; Start-Sleep -Milliseconds 50`
    : "Start-Sleep 30";
  const command = `$d = '${dir}'; $h = [IO.File]::Open((Join-Path $d '${id}.json'), 'Open', 'Read', '${share}'); [Console]::Out.WriteLine('held'); ${wait}; $h.Dispose()`;
  const holder = spawn("powershell.exe", ["-NoProfile", "-Command", command]);
  await new Promise<void>((resolve, reject) => {
    holder.stdout.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("held")) resolve();
    });
    holder.on("exit", () => reject(new Error("the holder ended before it held the file")));
  });
  return holder;
}

// One transcript line as Claude Code writes it (JSON Lines, keys in this order).
function toolResult(id: string, content: string, asList = false): string {
  const body = asList ? [{ type: "text", text: content }] : content;
  return JSON.stringify({ type: "user", message: { role: "user", content: [{ tool_use_id: id, type: "tool_result", content: body }] } });
}

function endNotice(taskId: string, toolUseId: string): string {
  const notice = `<task-notification>\n<task-id>${taskId}</task-id>\n<tool-use-id>${toolUseId}</tool-use-id>\n<output-file>C:\\t\\${taskId}.output</output-file>\n<status>completed</status>\n</task-notification>`;
  return JSON.stringify({ type: "user", message: { role: "user", content: notice } });
}

function taskStop(taskId: string): string {
  const call = { type: "tool_use", id: `toolu_stop_${taskId}`, name: "TaskStop", input: { task_id: taskId } };
  return JSON.stringify({ type: "assistant", message: { role: "assistant", content: [call] } });
}

// The start of an agent's launch text as measured (2026-11-05); its id comes after a sentence.
const agentLaunch = (id: string) =>
  `Async agent launched successfully. (This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)\nagentId: ${id} (internal ID - do not mention to user. Use SendMessage with to: '${id}', summary: "<5-10 word recap>" to continue this agent.)`;

// Each test starts powershell.exe (~0.5 s), so they run side by side.
void suite("status-writer hook", { skip, concurrency: true }, () => {
  void test("Stop counts the background tasks that started and haven't ended", async () => {
    const transcript = join(home, "transcript.jsonl");
    const lines = [
      toolResult("toolu_bash", "Command running in background with ID: b1. Output is being written to: C:\\t\\b1.output"),
      toolResult("toolu_agent", agentLaunch("a1f2"), true), // agents run in the background with no flag
      toolResult("toolu_monitor", "Monitor started (task b3, expires in 10m unless the source ends)"),
      toolResult("toolu_vrtx_ps", "Command running in background with ID: b4. Output is being written to: x"),
      toolResult("toolu_server", "Command running in background with ID: b6. Output is being written to: x"),
      toolResult("toolu_fg", "Exit code 0"),
      // Launch and stop texts quoted inside another tool's output (a grep of a transcript): escaped.
      toolResult("toolu_grep", toolResult("toolu_quoted", "Command running in background with ID: b5.")),
      toolResult("toolu_grep2", taskStop("b3")),
      endNotice("b1", "toolu_bash"),
      endNotice("b4", "toolu_vrtx_ps"),
      taskStop("b6"), // stopped: no notification follows
    ];
    writeFileSync(transcript, lines.join("\n") + "\n");
    const status = await runHook("stop", { hook_event_name: "Stop", last_assistant_message: "Tests run in the background.", transcript_path: transcript });
    assert.equal(status.state, "done");
    assert.equal(status.message, "Tests run in the background.");
    assert.equal(status.background, 2, "the agent and the monitor");
  });

  void test("Stop with no readable transcript, and every other event, writes background 0", async () => {
    const missing = await runHook("missing", { hook_event_name: "Stop", last_assistant_message: "Done.", transcript_path: join(home, "nope.jsonl") });
    assert.equal(missing.background, 0);
    const none = await runHook("none", { hook_event_name: "Stop", last_assistant_message: "Done." });
    assert.equal(none.background, 0);
    const working = await runHook("working", { hook_event_name: "PostToolUse", tool_name: "Bash" });
    assert.deepEqual([working.state, working.background], ["working", 0]);
  });

  void test("a status file held open for a moment still gets the Stop write", async () => {
    const holder = await holdOpen("held", true);
    const status = await runHook("held", { hook_event_name: "Stop", last_assistant_message: "Done." });
    assert.equal(status.state, "done");
    if (holder.exitCode === null) await new Promise((resolve) => holder.on("exit", resolve));
  });

  void test("a status file that stays held keeps its old state, and no temp file is left", async () => {
    const holder = await holdOpen("stuck", false);
    try {
      const status = await runHook("stuck", { hook_event_name: "Stop", last_assistant_message: "Done." });
      assert.equal(status.state, "working");
      const dir = join(home, ".claude", "session-status");
      assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith("stuck.json.")), []);
      assert.ok(existsSync(join(dir, "stuck.json")));
    } finally {
      holder.kill();
    }
  });

  void test("SessionEnd keeps a done status, marked ended, until the chat's next event", async () => {
    const done = await runHook("kept", { hook_event_name: "Stop", last_assistant_message: "All done." });
    const kept = await runHook("kept", { hook_event_name: "SessionEnd" });
    assert.deepEqual([kept.state, kept.message], ["done", "All done."]);
    assert.equal(kept.timestamp, done.timestamp, "the reply's own time, so a Mark for Later still holds");
    assert.equal(typeof kept.ended, "string");
    const next = await runHook("kept", { hook_event_name: "UserPromptSubmit" });
    assert.deepEqual([next.state, next.ended], ["working", undefined]);
  });

  void test("SessionEnd turns a working or waiting chat into done, interrupted, once", async () => {
    const working = await runHook("cut", { hook_event_name: "PostToolUse", tool_name: "Bash" });
    const cut = await runHook("cut", { hook_event_name: "SessionEnd" });
    assert.deepEqual([cut.state, cut.message], ["done", "Interrupted while working"]);
    assert.equal(cut.timestamp, cut.ended, "your turn since it was cut off, not since its last tool call");
    assert.notEqual(cut.timestamp, working.timestamp);
    const waiting = await runHook("asked", { hook_event_name: "PermissionRequest", tool_name: "Bash" });
    const asked = await runHook("asked", { hook_event_name: "SessionEnd" });
    assert.deepEqual([asked.state, asked.message], ["done", "Interrupted: Needs permission to use Bash"]);
    assert.equal(asked.timestamp, waiting.timestamp, "waiting on you since then");
    const again = await runHook("asked", { hook_event_name: "SessionEnd" });
    assert.equal(again.message, "Interrupted: Needs permission to use Bash", "a second end changes nothing but `ended`");
    const question = "Which one? ".repeat(30);
    await runHook("long", { hook_event_name: "PermissionRequest", tool_name: "AskUserQuestion", tool_input: { questions: [{ question }] } });
    const long = await runHook("long", { hook_event_name: "SessionEnd" });
    assert.equal(long.message, `Interrupted: Has a question: ${question}`.slice(0, 139) + "…", "cut like a reply's line");
  });

  void test("SessionEnd keeps a chat marked as your turn (to-do #36), marked; its next event drops the mark", async () => {
    const dir = join(home, ".claude", "session-status");
    const open: SessionStatus = { session_id: "turn", state: "open", cwd: "C:/projects/demo", project_dir: "C:/projects/demo" };
    assert.equal(await markYourTurn(dir, open), true);
    const marked = JSON.parse(readFileSync(statusPath("turn"), "utf8")) as Record<string, unknown>;
    const kept = await runHook("turn", { hook_event_name: "SessionEnd" });
    assert.deepEqual(kept, { ...marked, ended: kept.ended });
    assert.equal(typeof kept.ended, "string");
    const next = await runHook("turn", { hook_event_name: "UserPromptSubmit" });
    assert.deepEqual([next.state, next.marked, next.folder], ["working", undefined, "demo"]);
  });

  void test("SessionEnd writes no file for a chat that had none, and deletes a broken one or a cleared one", async () => {
    await pipeHook("never", { hook_event_name: "SessionEnd" });
    assert.equal(existsSync(statusPath("never")), false);
    mkdirSync(join(home, ".claude", "session-status"), { recursive: true });
    writeFileSync(statusPath("broken"), '{"session_id":"broken","sta');
    await pipeHook("broken", { hook_event_name: "SessionEnd" });
    assert.equal(existsSync(statusPath("broken")), false);
    await runHook("cleared", { hook_event_name: "Stop", last_assistant_message: "Done." });
    await pipeHook("cleared", { hook_event_name: "SessionEnd", reason: "clear" });
    assert.equal(existsSync(statusPath("cleared")), false, "/clear: that conversation left the tab");
  });

  void test("SessionEnd deletes the file of a run that isn't a VS Code chat, and keeps it with no entrypoint", async () => {
    await runHook("print", { hook_event_name: "Stop", last_assistant_message: "OK" });
    await pipeHook("print", { hook_event_name: "SessionEnd", reason: "other" }, home, "sdk-cli");
    assert.equal(existsSync(statusPath("print")), false, "claude -p: no tab can bring it back");
    await runHook("unknown", { hook_event_name: "Stop", last_assistant_message: "OK" });
    await pipeHook("unknown", { hook_event_name: "SessionEnd" }, home, undefined);
    const kept = JSON.parse(readFileSync(statusPath("unknown"), "utf8")) as Record<string, unknown>;
    assert.equal(typeof kept.ended, "string", "no entrypoint: kept, as before to-do #37");
  });

  void test("SessionEnd leaves a status file it can't read as it is", async () => {
    const holder = await holdOpen("locked", false, "None");
    try {
      await pipeHook("locked", { hook_event_name: "SessionEnd" });
    } finally {
      holder.kill();
    }
    if (holder.exitCode === null) await new Promise((resolve) => holder.on("exit", resolve));
    const status = JSON.parse(readFileSync(statusPath("locked"), "utf8")) as Record<string, unknown>;
    assert.deepEqual([status.state, status.ended], ["working", undefined]);
  });

  // Its own home: the sessions folder it makes must not reach the other tests' clean-ups.
  void test("SessionEnd deletes kept files over 7 days old whose chat isn't running, and nothing else", async () => {
    const at = mkdtempSync(join(tmpdir(), "session-inbox-unit-"));
    try {
      const dir = join(at, ".claude", "session-status");
      const sessions = join(at, ".claude", "sessions");
      mkdirSync(dir, { recursive: true });
      const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000);
      const ended = "2026-11-20T10:00:00.0000000-05:00";
      const files: Record<string, object> = {
        "old-gone": { ended },
        "old-running": { ended },
        "old-plain": {},
        "new-gone": { ended },
      };
      for (const [id, more] of Object.entries(files)) {
        writeFileSync(statusPath(id, at), JSON.stringify({ session_id: id, state: "done", ...more }));
        if (id.startsWith("old-")) utimesSync(statusPath(id, at), eightDaysAgo, eightDaysAgo);
      }
      const left = () => readdirSync(dir).sort();
      const all = ["new-gone.json", "old-gone.json", "old-plain.json", "old-running.json"];
      await pipeHook("closing", { hook_event_name: "SessionEnd" }, at);
      assert.deepEqual(left(), all, "no sessions folder: nothing deleted");
      mkdirSync(sessions);
      await pipeHook("closing", { hook_event_name: "SessionEnd" }, at);
      assert.deepEqual(left(), all, "an empty sessions folder: nothing deleted");
      writeFileSync(join(sessions, "1.json"), JSON.stringify({ pid: 1, sessionId: "old-running" }));
      writeFileSync(join(sessions, "2.json"), '{"pid":2,"sess');
      await pipeHook("closing", { hook_event_name: "SessionEnd" }, at);
      assert.deepEqual(left(), all, "a sessions file mid-write: nothing deleted");
      writeFileSync(join(sessions, "2.json"), JSON.stringify({ pid: 2, sessionId: "other" }));
      await pipeHook("closing", { hook_event_name: "SessionEnd" }, at);
      assert.deepEqual(left(), ["new-gone.json", "old-plain.json", "old-running.json"]);
    } finally {
      rmSync(at, { recursive: true, force: true });
    }
  });
});
