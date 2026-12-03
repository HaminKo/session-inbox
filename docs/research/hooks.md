# Research: Claude Code hooks and session status

What the hooks need to do, which events actually fire in the VS Code extension, and how to verify
the status-writer without a live session. Update in place; mark wrong findings wrong rather than
deleting them.

## Which events fire in the VS Code extension

- **`Notification` does NOT fire in the VS Code extension.** Source: the author's own
  `~/.claude/hooks/notify.ps1`, lines 12-13, measured 2026-10-31 — no `Notification` event in 4
  minutes of idle chats, while `Stop` fired after every reply. Consequence: the "waiting on you"
  state is driven by `PermissionRequest`, not `Notification`. (Measured on this machine's setup; if
  a future Claude Code version starts firing `Notification`, revisit.)
- **`PermissionRequest`** fires on a permission prompt. It also fires for Claude's questions
  (`AskUserQuestion`) — source: the comment in `notify.ps1`'s `PermissionRequest` branch, measured 2026-10-31. For `AskUserQuestion`
  the first question is at `tool_input.questions[0].question`; otherwise `tool_name` is the tool
  needing permission.
- **`Stop`** fires when a reply finishes. Payload has `last_assistant_message`.
  - It also fires when the reply ends with a background command (`run_in_background`) still
    running, so `done` can mean "reply over, Claude waits for its own command". Measured
    2026-11-05 on a real chat: `Stop` at 21:57:28 wrote `done` ("…still running in the
    background. I'll report it when it finishes.") while the background Bash task was running.
  - A background command dies with its Claude process. Same chat: at 22:02 it got a new process
    (all three open chats were restarted within 13 s; cause not confirmed, likely a VS Code
    restart or reload), and the transcript got a `<task-notification>` with status `stopped`
    ("didn't finish before the previous session ended"). No hook fired for that notification and
    no reply followed it: the status file stayed at the 21:57 `done`.
  - A background command that finishes normally starts a turn by itself, but that turn fires no
    `UserPromptSubmit` (measured 2026-11-05: the task ended at 03:16:27Z, the turn's first tool
    call still read the 03:15:03Z `done`; that call's `PostToolUse` then wrote `working` at
    03:16:31Z). So the first hook of such a turn is `PostToolUse`, or `Stop` if it calls no tool.
    (Before this was measured, this line said "not measured".)
  - How often (measured 2026-11-05, all transcripts in `~/.claude/projects/*/` changed in the last
    7 days: 254 transcripts, 7 projects): 122 of 1,077 replies (11%) ended with a background
    task still running. Background tasks: 238 (Bash 158, Agent 51, PowerShell 24, Monitor 3,
    SendMessage 2). For 85 of those 122 replies a task's end notice came later: median 4.7 min
    after the reply, 90% within 13.6 min, longest 38.4 min. The other 37 replies had only tasks
    that never got an end notice (15 tasks in all; killed with their process, still running, or
    their chat was closed, not checked which).
  - How it was counted: a background task is a `tool_use` with `input.run_in_background: true`, or
    one whose id later shows up in a `<task-notification>` (`<tool-use-id>…</tool-use-id>`, then
    `<output-file>`, then `<status>completed|failed|stopped</status>`; the same notice can appear
    on several lines, e.g. a `queued_command` as well as the `user` line). A reply is a
    `system` line with `subtype: "stop_hook_summary"`; it ended with a task running when a task
    started before it and its first end notice comes after it, or never.
  - Telling a background task at `Stop` time, from the transcript alone (measured 2026-11-05, same
    7 days of transcripts): its `tool_result` text starts with "Command running in background with
    ID: …" (Bash 20, PowerShell 7 with `run_in_background`), "Async agent launched successfully."
    (Agent 52, of which 37 had no `run_in_background`: agents run in the background anyway) or
    "Monitor started (task …, expires in 10m …" (Monitor 1). So `run_in_background` alone misses
    most agents. How: every `tool_use` of those tools, its matching `tool_result` by
    `tool_use_id`, the first 70 characters of its text grouped.
  - The same in raw transcript text, without parsing JSON (tried 2026-11-05 in PowerShell 5.1): a
    start is `"tool_use_id":"toolu_…","type":"tool_result","content":"` (or
    `…"content":[{"type":"text","text":"`) followed by one of the three texts; an end is
    `<task-notification>\n<task-id>…</task-id>\n<tool-use-id>toolu_…</tool-use-id>`, where `\n` is
    a backslash and an `n` in the file (the regex needs `\\n`; a plain `\n` matched nothing). The
    same words quoted inside a message (a grep's output, these notes) have escaped quotes (`\"`)
    and don't match the start pattern. Time with `ReadAllText` plus two `[regex]::Matches`
    (measured): 111 ms for the largest transcript (20.8 MB), 31 ms for a 1 MB one; PowerShell
    startup is ~0.3 s (measured once), so a `Stop` gets about a third slower at worst.
    (Superseded by the next point: the hook matches by task id, and whole hook runs were timed.)
  - What the hook does since to-do #27 (measured 2026-11-05, same 7 days of transcripts):
    - It matches tasks by task id, not tool-use id: the launch texts name it ("…with ID: b1x",
      "Monitor started (task b3x", and for agents "agentId: a7f…" after a sentence), and the end
      notice's `<task-id>` is the same (agents: 302 of 302 notices).
    - `TaskStop` (`"name":"TaskStop","input":{"task_id":"…"}`) ends a task too: 21 of 22 TaskStop
      calls were never followed by a notice for that task. No `TaskOutput`, `KillShell` or
      `BashOutput` calls were seen.
    - Matched by tool-use id with notices only, 17 of 236 tasks stayed open; by task id with
      TaskStop, 0.
    - Simulated at every reply (1,087): 92 replies would show as working; for 89 of them a task
      later got a `completed`/`failed` notice (Claude came back), 3 were wrong (the task was stopped
      or never ended, e.g. a dev server, in the reply that started it). Counting only tasks started
      since the user's last typed prompt was tried: still 3 wrong, and 5 right ones lost, so the
      whole transcript is scanned.
    - Timing of the whole hook process (3 runs each): `PostToolUse` 0.73–0.79 s; `Stop` 0.79–0.85 s
      on a 2.5 MB transcript and 0.86–0.89 s on the largest (20.8 MB). One end regex with a
      top-level `|` (notice or TaskStop) took 312 ms on its own on that file; two separate regexes
      took 19 ms.
  - Claude's own `status` in `~/.claude/sessions/<pid>.json` does not help: it turns `idle` at the
    same moment as `Stop`, with a background task still running (measured 2026-11-05: a reply
    ended with a background logger running, which read that file every 5 s; `idle` at 03:14:11Z,
    `Stop` wrote `done` at the same second).
- **`UserPromptSubmit`**, **`PostToolUse`**, **`SessionEnd`** — wired by to-do #1 (2026-11-01).
  `UserPromptSubmit` and `PostToolUse` are the `working` signal; `SessionEnd` deleted the status
  file until to-do #35, and since then keeps it as `done` (see "Kept at `SessionEnd`" below). `PostToolUse` carries `tool_name`; `UserPromptSubmit` and `SessionEnd` do not. Observed live
  in the VS Code extension:
  - `PostToolUse` fires: the building session's own status file was rewritten after each tool call.
  - `SessionEnd` fires when a chat tab is closed: its status file was deleted (user test,
    2026-11-01). Reopening the closed tab fires none of these hooks, so the row stays gone until
    the chat's next prompt or tool call writes it again (expected from the wiring). Intended: a chat
    you just reopened is in front of you. Showing it on reopen would need a `SessionStart` hook.
  - `UserPromptSubmit`: not yet seen on its own (the turn's first `PostToolUse` overwrites its write
    within seconds); the fake-payload test passes.

  (Corrected: an earlier version of this entry said all three were confirmed live; at that point
  only `PostToolUse` was.)

## Hook payload fields (stdin JSON)

Confirmed in use by `notify.ps1`: `cwd`, `hook_event_name`, `last_assistant_message` (Stop),
`tool_name` and `tool_input` (PermissionRequest), `message` (fallback).

Confirmed while building to-do #1 (2026-11-01):
- **`session_id`** is present and is the session UUID — it was the filename for this session's own
  live status file while the hook ran, so the `<session_id>.json` naming works. (`transcript_path`
  not needed yet, so not verified.)
- **`tool_name`** is present on `PermissionRequest` and `PostToolUse`, and is `null`/absent on
  `Stop`, `UserPromptSubmit` and `SessionEnd`.
- For `AskUserQuestion`, the first question is at `tool_input.questions[0].question` (as in
  `notify.ps1`).

## Worktree detection (no git process needed)

A linked git worktree's `.git` is a **file** (containing `gitdir: ...`); a main working tree's
`.git` is a **directory**. So the hook can decide cheaply:

```powershell
$isWorktree = Test-Path -PathType Leaf (Join-Path $cwd '.git')
```

This avoids launching `git` on every `PostToolUse`. The worktree's name can be the leaf of `$cwd`.
(If a folder is not a git repo at all, `.git` is absent and `$isWorktree` is `$false`.)

## Status file

Path: `~/.claude/session-status/<session_id>.json`. Suggested fields: `session_id`, `cwd`,
`project_dir` (the chat's start folder from `Project-Dir`, maybe with forward slashes; since to-do
#6, the folder a sidebar click opens; older files lack it), `folder`, `worktree`, `worktree_name`, `state` (`waiting`/`working`/`done`), `message`,
`tool_name`, `background` (since to-do #27: on `Stop`, how many background tasks the transcript
shows started and not ended, see `Stop` above; 0 for every other event; older files lack it; the
readers show a `done` with `background` > 0 as `working` until the chat's process restarts or
45 min after the reply), `ended` (since to-do #35: when `SessionEnd` kept the file; gone with the
chat's next hook write), `marked` (since to-do #36, `true` only: the extension wrote the file, see
"Written by the extension" below), `timestamp` (ISO-8601: when this state began for `waiting` and `done`, which fire once;
for `working` it is refreshed on every tool call, so it means "last activity" there; the sidebar
shows an age only for `waiting` and `done`, and "last activity" in the `working` tooltip). `message`
for `done` is the reply's first line only (at most 140 characters, Markdown removed by `Plain-Line`,
a word-for-word copy of the one in `notify.ps1`); the `notify.ps1` popup shows more of the reply
(since 2026-11-01, see docs/decisions.md).

Written UTF-8 without a BOM, to `<session_id>.json.<pid>.tmp` first and then swapped in with
`File.Replace` (or `File.Move` for a new file), so a reader never sees a half-written file.
`Move-Item -Force` was not used: it can delete the target before moving, leaving a moment with no
file at all. A failed swap is tried again, up to 10 tries 25 ms apart, then the old file is left
(since 2026-11-11, see "A lost `done`" below).

Dead end (measured 2026-11-01): `[System.IO.File]::Replace($tmp, $file, $null)` fails in Windows
PowerShell 5.1 with "The path is not of a legal form", because PowerShell passes `$null` to a .NET
`string` parameter as `""`. Every update to an existing status file failed, so each session stayed
frozen at its first state, and the `catch` hid it. Fix: pass `[NullString]::Value`. Tests must
cover updating an existing file, not only creating new ones.

**A lost `done` (2026-11-11, measured; fixed the same day by retrying the swap):** two finished chats (video-downloader
02:35, falconpaladin 03:12, Claude Code 2.1.319) stayed `working`. Their transcripts show the
`Stop` hooks ran (`stop_hook_summary`, status hook 730 / 600 ms, no errors) and `notify.ps1` popped
up with the reply, but the status file still held the last `PostToolUse` write (mtime and
`timestamp` seconds before the `Stop`). Replaying the same `Stop` payload (rebuilt from the
transcript) wrote `done` every time (1 scratch run, 15 replace runs, 10 runs in the real folder).
Cause: in the real `~/.claude/session-status/`, 2-6% of `File.Replace` calls fail with "Unable to
remove the file to be replaced" (15 of 522, then 14/248, 2/70, 15/621 at write gaps of ~80, 400 and
15 ms; a `.txt` name fails too, 5 of 200). The `catch` drops the write, which is harmless for
`PostToolUse` (the next event rewrites it) but final for `Stop` and `PermissionRequest`. Every
failure succeeded on one retry 25 ms later (31 of 31), so the fix is to retry the swap, as
`extension/src/tray.ts` already does for `.tray-looks`. Who holds the file is not found: 0 failures
in other folders (Temp, Documents, `~/.claude/<new folder>`, a new subfolder of session-status),
none with a second copy of the tray script reading a test folder (0 of 344), six Node or six
`Code.exe`-as-Node copies of the extension's watch-and-read (0 of 304 each), or the Restart Manager
(saw no holder, even right after a failure). How often it hits a real `Stop` is not measured: 2 of
the ~13 `Stop`s logged by `notify.ps1` 02:00-03:40 were seen lost, the others couldn't be checked.
The fix tries the swap up to 10 times, 25 ms apart (about a quarter of a second at worst), then
leaves the old file as before. `extension/test/unit/sessionStatusHook.test.ts` holds the file open
the blocking way (read, no delete sharing) and lets go 50 ms after the hook's temp file appears:
that test fails on the old hook and passed 8 of 8 runs on the new one; a file held the whole time
keeps its old state and leaves no `.tmp`.

Keep the writer tiny and WinForms-free — it runs on every `PostToolUse`. The heavy popup work
stays in `notify.ps1`, which this project changes only when the user asks (see docs/decisions.md).

**Measured cost (2026-11-01):** running `session-status.ps1` synchronously costs ~**374 ms**
wall-clock per call (5-run average; measured, not estimated). This is almost entirely
`powershell.exe` 5.1 startup, not the script body. It is wired synchronously on purpose, so events
stay ordered and a late `working` write can't overwrite `done`. If that per-tool-call latency turns
out to be noticeable in real use, options are: throttle `PostToolUse` writes (e.g. skip if the file
was touched < N seconds ago), drop the `PostToolUse` hook entirely (relying on `UserPromptSubmit`
for `working`), or move the writer to a faster runtime. Left unthrottled: the user chose "measure
first, throttle only if noticeable", and noticed no slowdown in the live test (2026-11-01).

**Reader (extension, to-do #4):** `extension/src/statusFolder.ts` reads every `*.json` in the
folder and skips files that don't parse or have no valid `session_id`/`state`, so `.tmp` files and
a file deleted mid-read are harmless. It watches with `fs.watch` (debounced ~100 ms) and waits for
the folder to appear if it doesn't exist yet. `SESSION_INBOX_STATUS_DIR` overrides the folder (tests
only). Since to-do #5 step A, `extension/src/sessionSource.ts` runs the reads, watchers and 30 s
timer once and feeds every view (status bar, later the sidebar).

**Leftover files (user test, 2026-11-01):** status files outlive some closed chats. Two `done`
files (PeacefreeWeb 15:50, sc-map-library 16:30) were still in the folder at 18:14, and the user
confirmed both chat tabs were closed. How they were closed (tab, whole window, VS Code quit) was not
recorded. Closing a single tab is known to delete the file (see above), so the likely gap is a
window close or VS Code quit that never fires `SessionEnd`; not measured yet. Effect: the status bar
counts them as waiting forever, until the file is deleted by hand.

**Is the chat still running? (to-do #10 research, 2026-11-01, measured on Claude Code 2.1.314)**
- Each chat in the VS Code extension is its own `claude.exe` process (the extension's
  `resources/native-binary/claude.exe`, child of a `Code.exe` extension host). Hooks run as
  `claude.exe -> bash.exe -> bash.exe -> powershell.exe` (seen with `notify.ps1` mid-run).
- Claude Code keeps **`~/.claude/sessions/<pid>.json`** per running process:
  `{"pid", "sessionId", "cwd", "startedAt", "procStart", "version", "kind": "interactive",
  "entrypoint": "claude-vscode", "status": "idle", "updatedAt", ...}`. Undocumented, internal
  format. At 18:30 there were 11 such files, each with a live PID, and they matched the 11 status
  files one to one. No stale `<pid>.json` was left from earlier chats that day (including chats
  open before a VS Code restart at 15:41), so Claude removes or cleans them up; whether a killed
  process leaves one behind is not measured.
- Only resumed chats show the session on the command line (`--resume=<first 8 chars>`); new chats
  don't, so the command line can't map every chat.
- One of the two leftovers from the user test (`5dcc3012`, sc-map-library, `done` 16:30) still had
  a live process (PID 38336, started 16:29, `status: "idle"`) at 18:30. So at least that leftover
  is not explained by a process that died without `SessionEnd`. Asked, the user thought the tab
  was probably still open (the chat shows only idle time, no clock time), so it was most likely a
  real open chat, not a leftover. Not settled: whether some way of closing a tab leaves the
  process running.
- **Used by the extension (to-do #10):** a status file counts only if its `session_id` is the
  `sessionId` of a `<pid>.json` whose PID is running. Folder missing or empty, or any file
  unreadable or without a valid `pid`/`sessionId` -> nothing hidden (code review: an empty folder
  first meant "no chat running", which would hide every chat if Claude stopped writing there). First real run (18:40): 11 status files, 12 live sessions,
  nothing hidden. `SESSION_INBOX_SESSIONS_DIR` overrides the folder (tests only).
- `/clear` (raised by the code review): user test 2026-11-01 18:45, after a `/clear` and a new
  prompt in an open chat, every status file (11) still matched a `<pid>.json` sessionId, so no live
  chat was hidden. Both new session ids there had a freshly started process (18:42, 18:43), so
  whether `/clear` rewrites `sessionId` in place or starts a new process was not told apart; either
  way the match held.
- Window close (same user test): after the user closed a whole window with finished chats, the
  count in the Extension Development Host dropped. Both chats of the falconpaladin window
  (`6f8066d5`, `2cd4efc7`) were gone afterwards, as status files and as processes; the status files
  were deleted, so `SessionEnd` likely fired on that window close (which window was closed was not
  recorded).
- Not measured: which close paths (close window, quit VS Code) fire `SessionEnd`. With the process
  check it no longer matters for the count, only for whether the file is deleted or just hidden.
- A dead chat can leave its `<pid>.json`, and the PID gets reused (measured 2026-12-02): `33192.json`
  (slide-out, `f5189ce0`, started 11-30 03:13, last written 03:23) was still there while PID 33192
  was `Discord.exe`, created 11-30 17:47. So the process check counts it as running ("a reused PID
  keeps a gone chat counted"). Here the same session also had a real process (50496, resumed 12-01),
  so by the code it gives a second "Open" row for slide-out, and one that stays after that window
  closes, while Discord runs. `procStart` is the process start as a Windows FILETIME string; for
  live chats (50496, 66976) it equals `Get-Process` `StartTime.ToFileTime()` exactly, for 33192 it
  is 03:13 vs Discord's 17:47, so it tells a reused PID apart. Fixed by to-do #32 (next bullet).
- **Used since to-do #32 (2026-12-02):** a `<pid>.json` counts only if its PID's process started
  within 1 s of `procStart`. The extension asks one `powershell.exe` for the start times of PIDs it
  hasn't seen with that `procStart` (`extension/src/processStart.ts`) and keeps each answer for up
  to 10 min, so a lookup runs once per new chat and once per 10 min per window. Measured on the
  real folder: first read 220 ms (14 files, 13 live, 33192 left out), the next read 1 ms; a bare
  `powershell.exe` start is ~150 ms of that (each timed once). The
  tray compares with `StartTime` of the processes it already lists. Counted as before (PID only):
  `procStart` not a digit string between 2000 and tomorrow (so a change of unit can't hide every
  chat), start time unreadable (PowerShell gives `$null` for another user's or a system process,
  no error), lookup failed. Left over: a PID reused by a system or admin process stays counted.
- PowerShell `-Command` ends with exit code 1 when its last statement threw, even if a `try/catch`
  caught it (measured, 5.1): the lookup ends with `exit 0`, or a PID that had exited failed it.
- Alternative measured, not used: Node lists Windows named pipes (`readdirSync("//./pipe/")`) in
  ~2 ms with no process, and each live chat has its `messagingSocketPath` pipe
  (`LOCAL\cc-msg-...`): 12 pipes for 12 live chats, none for the leftover 33192. Not used because
  it adds a second undocumented field, and a chat with no pipe (messaging off, an older version)
  would be hidden; the start time is the OS's own fact.
- Same day: next to each `<pid>.json` there is now a `<pid>.<64 hex>.key` file (new, purpose
  unknown); the reader only takes `*.json`, so they change nothing.
- Asked 2026-12-02 why a closed session-inbox window stayed in the inbox: the project has a
  hand-set status ("No Current Tasks"), so it stays as a "Closed" row by design (to-do #28); no
  chat of the old window was left running.
- `<pid>.json` fields (to-do #14, 2026-11-02, Claude Code 2.1.314, measured): `cwd` is the chat's
  start folder and stays so when the shell moves into a subfolder (a chat's shell in `extension/`,
  its file still said the repo root; the file isn't rewritten on `cd`). `startedAt` is Unix ms.
  `status` is `"idle"` or `"busy"` (a chat mid-reply showed `busy`); other values not seen. After a
  VS Code restart the restored chats get new processes (7 of 9 started within ~2 min of the
  reopen) but no status file, because no hook fires until their next prompt; there is no
  `SessionStart` in the writer, so a brand-new tab has no status file either.
- Not every restored tab gets a process (2026-11-02, after a second VS Code restart, measured): 6
  live `<pid>.json`, all started 08:56, one per window/folder, while the user had 4 Claude tabs
  open for session-inbox alone (3 session-inbox processes and 2 sc-map-library before the
  restart). So the other tabs have no process and no `<pid>.json`, and the inbox can't list them.
  Confirmed by the user the same day: clicking each of the other restored tabs (no prompt sent)
  added one "Open" row per tab, so Claude Code starts only the visible tab's chat per window and a
  tab's process starts when it is shown. Listing dormant tabs would need VS Code's per-window
  `window.tabGroups` (title only, no session id), published to a shared file by each window: not
  built, see docs/todo.md Later.
- A restored chat keeps its session id (2026-12-02, measured, to-do #33): the building chat's id
  was the same before and after a full VS Code quit and restart; its new process started 16:26:58.
  The restart had deleted its status file (`SessionEnd`), so it was "Open" until its next prompt.
  (Since to-do #35 `SessionEnd` keeps the file, so such a chat comes back as Done.)

## Written by the extension: Mark as Your Turn (to-do #36, 2026-12-03)

The one status file the hook doesn't write. Right-click **Mark as Your Turn** on an Open row (a
running chat with no status file) creates `<session_id>.json` with the fields the hook would write
for that chat (`cwd` and `project_dir` from the chat's `~/.claude/sessions` file, `folder` its last
part, `worktree` when `.git` there is a file), `state` `done`, `message` "Marked as your turn",
`tool_name` null, `background` 0, `timestamp` the click time (UTC, `toISOString`, 3 decimals; every
reader parses both formats), and `marked: true`. Written to `<session_id>.json.<pid>.tmp` and
hard-linked to the name (`fs.link`), which fails with `EEXIST` when the name is taken: a hook's file
is never replaced and a reader never sees half a file. The hook's own writes build a fresh object, so
the next event drops `marked`; `SessionEnd` adds `ended` and keeps every other field (tested in
`sessionStatusHook.test.ts`). **Remove Your Turn** deletes the file only while it still has `marked`
and `done`. Decision: docs/decisions.md 2026-12-03.

## Kept at `SessionEnd` (to-do #35, 2026-12-02)

`SessionEnd` fires both when a tab is closed and when VS Code ends every chat (restart, update,
quit), and the hook can't tell which. Since to-do #35 it keeps the status file instead of deleting
it: a `done` file gets `ended` (the time) and keeps its `timestamp`; a `working` or `waiting` one
becomes `done` with "Interrupted while working" or "Interrupted: <its message>" (the reply or the
question died with the process; cut to 140 characters like a reply's line). A `working` one also
gets the end time as `timestamp` (to-do #37: its own was the last tool call, and the row reads it
as "your turn since"); a `waiting` one keeps its own (waiting on you since then). Still deleted: a
broken file, any file when the payload's `reason` is `clear` (that conversation left the tab;
whether the VS Code extension sends `reason` is not measured), and since to-do #37 the file of a run
whose `CLAUDE_CODE_ENTRYPOINT` is set and isn't `claude-vscode` (`claude -p`, a terminal chat, the
desktop app: no tab brings it back; measured values below; with no variable the file is kept, so a
Claude Code that stopped setting it keeps working as before). A file that can't be read just then
(held open) is retried for ~0.25 s, then left as it is. The next hook write replaces the file
without `ended`.
- Why it works: a status file is matched to a running chat by session id (`onlyLive`), and a
  restored chat keeps its session id (measured, "A restored chat keeps its session id" above). So
  the restored chat's new process makes the kept file count again, and a closed chat's file stays
  hidden. Two reader rules for files with `ended` (`onlyLive`, the tray's `Is-Live`): they count only
  when every running process of the chat started after `ended` (to-do #37; not the closing process
  while it exits, nor a second tab that ran all along; a VS Code restart's chats started ~25 s after
  the quit, measured below), and when the running chats can't be told (no usable
  `~/.claude/sessions`) they are hidden, else a week of closed chats would count.
- Clean-up: each `SessionEnd` also deletes files with `ended` whose last write is over 7 days old and
  whose session id no `~/.claude/sessions/*.json` names (a stale `<pid>.json` keeps a file longer,
  never shorter). Nothing when that folder is missing or empty, or any file in it can't be read or
  has no `sessionId` (Claude rewriting it just then; code review), like `readLiveSessions`. A file
  rewritten since the listing (a restored chat prompted just then) is not deleted.
  Why: every closed chat now leaves a file; 532 top-level transcripts were written in the 30 days
  to 2026-12-02 (measured, ~18 a day; that counts chats, so the number of closes is an estimate),
  about 125 files at most with 7 days (estimate). A tab not shown for 7 days after a restart is
  "Open" when shown.
- Measured: a `SessionEnd` on a waiting chat's file took 0.5 s in total from the shell (mostly
  `powershell.exe` start-up, as for every event).
- `Add-Member -Force` re-adds `message` and `state`, so they move to the end of the JSON; readers
  don't care about the order.
- Several chats at one quit (raised by the code review, which said Claude Code cuts `SessionEnd`
  hooks off after a short time; not checked): at a second real restart (2026-12-03 02:00, measured)
  all 4 open chats got `ended` within 1 s (02:00:49-50): three done chats and one waiting on an
  AskUserQuestion question, which became done "Interrupted: Has a question: ...". Not measured with
  more chats; a hook cut off would leave the file's last state, as before #35.
- First real restart with the new hook (2026-12-02, measured from the files, the sessions folder and
  the transcript): VS Code quit at ~22:07:40 and its chats restarted 22:08:05-22:08:13. A done chat
  (this build's) got `ended` at 22:07:40 and was Done again after the restart; its next prompt
  replaced the file. A chat that was done with a background `Start-Sleep` still running (`background`
  1) got no `ended` at the quit: its file was left as it was. Its transcript got a `stopped`
  task-notification at 22:08:07 (the restore), and its file got `ended` at 22:09:19, when its
  restored process ended (why it ended then: asked the user). One sample each, so not told apart:
  its quit-time hook was cut off, or no `SessionEnd` fires for a chat with a background task at a
  quit. Either way its old state stays, which for a `done` still counts once the chat is restored.
  A first restart, done before Install Hooks, ran the old hook: those chats' files were deleted and
  they stayed "Open" (expected).
- Not measured: whether a VS Code crash fires `SessionEnd` at all. If not, the hook doesn't run and
  the file keeps its last state: a `done` survives (as before), a `working` one stays "Working"
  after the restart until the chat's next prompt.
- Code review findings (2026-12-03; decisions in docs/decisions.md, fixes in to-do #37):
  - `SessionEnd` runs while the closing process still runs; its `<pid>.json` goes only when it
    exits (code review; the user's test "a closed tab disappears" passed, so it does exit). Until
    then `onlyLive` counted the kept file. Fixed in to-do #37: a kept file counts only once every
    process of the chat started after `ended`. (In the to-do #37 probe the `<pid>.json` was still
    there at `SessionEnd` with the CLI 2.1.310 and already gone with VS Code's 2.1.334, both `-p`
    runs; an interactive VS Code tab not measured. The rule holds either way.)
  - Known limit (kept, not fixed): one chat open in two tabs (two processes, one session id). Closing
    one rewrites the shared file as done + `ended` while the other still works or waits. After
    to-do #37 that file is hidden (the other process started before `ended`), so the chat shows as
    "Open" (not counted; `openSessions` gets only the files `onlyLive` shows, from to-do #37's
    review) until the other tab's next hook event, and a question waiting there leaves the inbox
    until it's answered.
  - Possible race (to-do #37's review; not seen): `ended` is the time the hook ran (after
    PowerShell's ~0.5 s start-up), so a restored process that started before that would leave the
    kept file hidden and the chat "Open" (as before #35) until its next event. A full restart's chats
    started ~25 s after the quit (measured above); Reload Window not measured.
  - The VS Code extension sets `CLAUDE_CODE_ENTRYPOINT` itself (read in its bundled `extension.js`,
    2.1.334, 2026-12-03): both ways it starts `claude.exe` assign `claude-vscode` over the inherited
    environment, so a VS Code started from a terminal chat (`cli` in its environment) still gives its
    chats `claude-vscode`. (The Agent SDK in it sets `sdk-ts` only when none is set.)
  - Tray read loop (`Read-JsonFiles`' read + `ConvertFrom-Json`, Windows PowerShell 5.1, 5 runs,
    measured 2026-12-03): the real folder with 24 files ~5 ms; 150 copies of a status file 26-42 ms.
    The tray runs it every 2 s.
  - `~/.claude/sessions` read every ~30 ms for 90 s (2,897 rounds, 17 chats, measured 2026-12-03):
    0 rounds with a file that couldn't be parsed or had no `sessionId`. Only 5 rewrites happened,
    so weak evidence that Claude's rewrites are never seen half-written.
  - `CLAUDE_CODE_ENTRYPOINT` is `claude-vscode` in a VS Code chat's Bash tool shell (2026-12-03), and
    `CLAUDE_PID` is set there too.
  - Hooks get `CLAUDE_CODE_ENTRYPOINT` (measured 2026-12-03, to-do #37): `claude -p "Reply with just
    OK."` with a probe hook on `UserPromptSubmit`, `Stop` and `SessionEnd` (`--settings` a temp file,
    `--setting-sources project` so the global hooks didn't run), each hook logging the variable and
    the chat's `~/.claude/sessions` file:
    - The CLI (2.1.310) with every `CLAUDE*` variable removed, as from a plain terminal: `sdk-cli` in
      all three hooks, `CLAUDE_PID` set. Its sessions file: `kind` `interactive` (also for `-p`),
      `entrypoint` `sdk-cli`, still there at `SessionEnd` with the process running. `reason` `other`.
    - VS Code's bundled `claude.exe` (2.1.334) started from a VS Code chat's shell, so the variable
      came in already set: `claude-vscode` in all three hooks (passed on, not replaced). So a
      `claude -p` that a VS Code chat runs counts as a VS Code chat, and `SessionEnd` keeps its file
      (accepted in to-do #37: rare, and cleaned up after 7 days). Its sessions file was already gone
      at `SessionEnd`.
    - Inferred, not measured inside a real VS Code chat's hook: a VS Code chat's hooks see
      `claude-vscode` (its process has it, and hooks get the process's variables, as above).
    - Not measured: an interactive CLI chat (expected `cli`), the desktop app.
    - With to-do #37's hook installed (2026-12-03 03:22, measured): the CLI's `claude -p` with the
      `CLAUDE*` variables removed and the global hooks on left no status file after it ended. A real
      VS Code tab close or restart with the new hook: not yet seen (the user skipped the manual
      tests; check the next restart's files).
    - So the sessions file is no use to tell runs apart at `SessionEnd`: it may be gone by then, and
      `kind` is `interactive` for `-p` too.
  - Not seen: `.tmp` leftovers from a hook cut off between write and swap (0 in the folder,
    2026-12-03, after a month of `Save-Status` writing them).

## Verifying without a live session

Pipe a fake payload into the writer and check the file it writes (works, 2026-11-01). Always send a
second event for the same `session_id` too: updating an existing file is a separate code path (see
the dead end above). Delete the test file afterwards:

```powershell
$hook = "$env:USERPROFILE/.claude/hooks/session-status.ps1"
'{"session_id":"test123","cwd":"C:/tmp/demo","hook_event_name":"PermissionRequest","tool_name":"Bash"}' |
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hook
Get-Content "$env:USERPROFILE/.claude/session-status/test123.json"   # state: waiting
'{"session_id":"test123","cwd":"C:/tmp/demo","hook_event_name":"Stop","last_assistant_message":"Done."}' |
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hook
Get-Content "$env:USERPROFILE/.claude/session-status/test123.json"   # state: done
Remove-Item "$env:USERPROFILE/.claude/session-status/test123.json"
```

## Editing files in `~/.claude/hooks/` (reset incident, 2026-11-01)

Measured: `notify.ps1`, changed in place with Claude's Edit tool, was put back to its exact original
(same bytes, and the original timestamp 01:37:14) within 80 seconds after a turn ended, while the
user reverted nothing. In that window no other Claude session wrote the file (their transcripts show
no write), and every other file edited in the same turns stayed changed. Claude Code's file history
held that exact original as this session's snapshot, and a copy back from it keeps the timestamp.
VS Code also kept reporting diagnostics for the original text after the edits.
Likely cause (not confirmed): the VS Code extension restored that one file, which is outside the open
workspace, from the session's checkpoint.
What to do: build a hook change in a separate file and install it with a shell copy (`Copy-Item`),
keep backups in `~/.claude/hooks/backups/`, and afterwards compare the installed file's hash with
the backup. (The reinstalled version, written this way, is the test of this theory.)

## Popup click refused by Windows (focus fallback, 2026-11-01)

Symptom: clicking a `notify.ps1` popup sometimes leaves the VS Code window behind; the log says
`[clicked: Windows refused the focus change]`. 22 of 203 clicks in `notify.log` (2026-10-31 to
2026-11-01, counted), in runs; seen in sc-map-library and PeacefreeWeb at 14:45, 14:53, 15:10, 15:22.

Candidate causes, and what tested them:
1. The popup is `WS_EX_NOACTIVATE`, so the click may not count as the "last input" for the
   foreground-lock rule. Not tested directly (needs a real click on a refused run); unknown.
2. The empty `SendInput` retry is ignored. **Confirmed.** The log has 0 "after an empty input"
   lines, though the retry existed from the 01:37 version on (7+ refusals since). Live test (below):
   after the empty input, `SetForegroundWindow` returned **true** while Brood War stayed in front.
   So its return value can't be trusted; the hook now checks `GetForegroundWindow()`.
   (Corrects the 2026-11-01 note in `notify.ps1` that the empty input fixed a refused test window.)
3. An elevated window in front (UIPI blocks `SendInput`). Not tested; unlikely, since at 15:22 the
   front window was probably another VS Code window.

Live test (measured 2026-11-01, Brood War in front): one background PowerShell shows a test window
without activating it; a second one (no user input) tries to bring it to front, one method per run:

| Method | Returned | In front after |
|---|---|---|
| plain `SetForegroundWindow` | false | Brood War |
| empty input + retry | true | Brood War |
| Alt tap (`keybd_event(VK_MENU)`) + retry | true | test window |
| `AttachThreadInput` to the front thread + retry | true | test window |
| plain again (control) | true | test window |

The last control passing means the runs affected each other (once one background change got
through, Windows let the next one through too), so "AttachThreadInput alone works" is not proven:
only the Alt tap ran from a clearly refused state. One run each; not repeated, to keep from
pulling the user's game out of focus again.

Fix in `notify.ps1` `BringToFront` (backup before: `~/.claude/hooks/backups/notify.ps1.before-focus-fallback-2026-11-01`;
after: `notify.ps1.focus-fallback-2026-11-01`). Each attempt checks the real foreground (up to
200 ms); the log names the one that worked:
1. `SetForegroundWindow` → `window brought to front`
2. empty input + retry → `... after an empty input` (kept, to see if it ever helps)
3. `AttachThreadInput` to the front window's thread, `SetForegroundWindow` + `BringWindowToTop`,
   detach → `... after attaching to the front window's thread`
4. Alt tap + retry → `... after an Alt tap`. Last because a lone Alt can open the old window's menu
   bar (VS Code) or reach a game.
5. otherwise `Windows refused the focus change`.

The popup itself is unchanged (still `WS_EX_NOACTIVATE`, never takes focus). Open: watch the log for
which line replaces "refused"; if refusals remain, test cause 1 (focus on `MouseUp` instead of
`MouseDown`) or 3.

**Follow-up (2026-11-01, later the same day):** the fallbacks did not save every click. Installed
15:29:41 (hash checked, not reset); of the next 4 clicks on real windows, 3 worked on the first try
and 1 was refused after all four attempts (15:35:19, session-inbox). The user believes another VS
Code window was in front (from memory, not logged).
- Not reproducible on demand: a background process calling the installed `BringToFront` brought
  claude-practice in front of Brood War, and then session-inbox in front of claude-practice, both on
  the **first** attempt (measured). So the lock depends on state not yet known; the earlier
  test's plain refusal was not a permanent condition.
- A wrong-window match was checked: only one visible window matches session-inbox, and the
  Extension Development Host's title (`[Extension Development Host] Welcome - Visual Studio Code`)
  has no folder name. Unlikely, though the windows at 15:35 can't be checked now.
- `ForegroundLockTimeout` in `HKCU:\Control Panel\Desktop` is 1,911,550,888 ms (~22 days; Windows'
  default is 200,000), so on this PC the lock never expires by itself. Left alone: it's a
  system-wide setting.
- Next step taken: a refusal's log line now says what was in front and what each fallback did, e.g.
  `[clicked: Windows refused the focus change; in front: "..." (Code, not admin); attach: attached,
  still refused; Alt tap: refused]`. The front window is read before the fallbacks run. The admin
  check (`TokenElevation`, or "token not readable") was only tried on a non-admin window (Brood War
  → "StarCraft, not admin"). Backup of this version: `notify.ps1.refusal-log-2026-11-01`.

**Found: Start/Search in front (2026-11-01, measured).** The first refusal with the new log line
(15:53:21) said `in front: "Search" (SearchHost, not admin); attach: failed; Alt tap: refused`.
User test: opening Start with the Windows key and then clicking a test popup was refused 2 of 2
times, same line. The popup never takes focus, so a click on it doesn't close Start; while
Start/Search is in front, Windows refuses every attempt (plain, empty input, attach, Alt).
Likely the cause of other refusals too, e.g. the Windows key pressed to leave a full-screen game,
or the 15:35 one remembered as "VS Code in front"; not provable for those, they weren't logged.
- Test of the fix (user ran it once): with Search in front, an Escape key press closed it (VS Code
  was in front 300 ms later), and then `BringToFront` worked on the plain first attempt.
- Fix: `BringToFront` first checks the front window's process; if it is `SearchHost` or
  `StartMenuExperienceHost`, it presses Escape (only then, since the key goes to the front window)
  and waits up to 300 ms for it to close. The log line then starts with
  `Start/Search closed with Escape, then ...`. Backup: `notify.ps1.close-start-2026-11-01`.
- Real popup click with Start open after this install: passed once (user test, 16:00:31, log
  `[clicked: Start/Search closed with Escape, then window brought to front] claude-howto`).
  Two earlier tries logged "no VS Code window found": the target window had been closed, so they
  never reached the new check.

## Popup named after a subfolder: `cwd` follows the shell (2026-11-01, measured)

Symptom: a click logged `[clicked: no VS Code window found] extension`; the popup said
"Claude: extension" for a session-inbox chat. Cause, confirmed: the payload's `cwd` is the chat's
current shell folder, not where it started. That chat's transcript has `cwd` = `...\extension` on
282 of 364 lines (after a `cd extension` for npm), while its `~/.claude/sessions/<pid>.json` still
says `cwd` = the repo root. `notify.ps1` names the popup `Split-Path -Leaf $data.cwd`, and the
window match needs that name as a whole title part, so "extension" matches no window. The same
name drives the focus check, one-popup-per-project and the auto-close, so all of those miss too.
`session-status.ps1` has the same `Split-Path -Leaf $cwd` (sidebar would show "extension").

Fix (installed 21:11, hashes checked): both hooks use `Project-Dir` (docs/decisions.md):
`$env:CLAUDE_PROJECT_DIR`, else the matching `~/.claude/sessions/*.json` `cwd`, else payload `cwd`.
- Measured: `CLAUDE_PROJECT_DIR` is set for hooks in the VS Code extension, as
  `c:/Users/.../session-inbox` (forward slashes, lowercase drive). After the chat's PowerShell moved
  into `extension/`, the payload `cwd` was `...\extension` and `CLAUDE_PROJECT_DIR` still the root.
  (The Bash tool resets its folder before the hook runs, so it never showed the subfolder.)
- Fake payloads on copies writing to a temp folder: session-file fallback → "session-inbox"; env set →
  its leaf; unknown session → payload `cwd` leaf. `notify.ps1` copy: `[Stop] session-inbox`.
- Status writer time, 3 runs each, old vs new: 404-499 ms vs 413-462 ms (no difference).
- Real popup click, passed once (user test, 21:16-21:17): this chat's PowerShell in `extension/`,
  log `[Stop] session-inbox`, then `[clicked: window brought to front] session-inbox`.

## Sidebar click opens the project's window (to-do #6, 2026-11-01)

- The status file gained `project_dir`; a fake payload with `CLAUDE_PROJECT_DIR=C:/demo/proj` and
  `cwd` `C:\demo\proj\sub` wrote `"project_dir":"C:/demo/proj"` (measured). Note: the hook always
  writes to the real `~/.claude/session-status/`; `SESSION_INBOX_STATUS_DIR` is read only by the
  extension, so delete the test file afterwards.
- The extension runs `vscode.openFolder` with `forceNewWindow: true`. GUI test (VS Code 1.144,
  measured): a folder no window has opens a second window; clicking a row for a folder that is
  already open (the other window's or the clicking window's own) adds no window. Whether the OS
  actually raises the other window is for the user test (Playwright's clicks are not OS input).

## Popup click shows the chat's own tab: the `.reveal` file (to-do #9, 2026-11-01)

- On a popup click, `notify.ps1` (`Write-RevealRequest`, before `BringToFront`) writes
  `~/.claude/session-status/.reveal`: `{"session_id":"…","project_dir":"…","at":<ms since 1970>}`,
  UTF-8 without BOM, under a temp name then renamed. Only if that folder exists; any failure is
  swallowed so the window still comes up. Not `*.json`, so status readers skip it.
- Every window's Session Inbox watches the folder; the window with `project_dir` among its workspace
  folders (case and slash direction ignored) runs Claude Code's `claude-vscode.primaryEditor.open`
  with the id, if `at` is at most 15 s old. A sidebar click on another window's chat writes the same
  file. Why a file and not a URI: docs/research/claude-tabs.md.
- Measured: the PowerShell writer, run against a temp `USERPROFILE`, wrote
  `{"project_dir":"c:/Projects/demo","session_id":"abc-123","at":1793589147470}`, first bytes
  `{"p` (no BOM), no temp file left. GUI test (stand-in Claude Code in `test/gui/fake-claude`): a
  request for the window's folder is shown, one for another folder ignored. User test with the real
  Claude Code 2.1.314 (2026-11-01, extension installed from the `.vsix`): passed; the click showed the
  chat's own tab.

## Re-notify: a reminder through `notify.ps1` (to-do #7, 2026-11-01)

- `extension/src/renotify.ts`: a `waiting` chat past `sessionInbox.renotifyMinutes` (default 10,
  `0` = off), counted from its status `timestamp`, gets one reminder per wait (session id +
  timestamp; a new permission prompt is a new wait). Checked on every status read, so also on the
  30 s re-read. Only the window that has the chat's `project_dir` open sends it. Kept in memory, so
  a reload reminds a chat already past the threshold once more. While that window has focus the
  reminder is held back, not spent (`notify.ps1` would skip it as "window in focus"); it goes out
  on the first read after you leave the window. The GUI test can't take focus from its window
  (`blur()`, `minimize()` and a faked DOM blur with `document.hasFocus` overridden all failed,
  2026-11-01), so `SESSION_INBOX_IGNORE_FOCUS` turns the hold off there.
- Known gap (code review): a prompt cancelled with Esc may leave the status `waiting` (not
  measured which events fire then); such a chat would get a reminder for a prompt that's gone.
- Payload on stdin, `CLAUDE_PROJECT_DIR` set to the project folder:
  `{"hook_event_name":"SessionInboxReminder","session_id":"…","cwd":"<project_dir>","message":"Still waiting (12 min): Needs permission to use Bash"}`.
  `notify.ps1` (unchanged) sends an unknown event to its `default` branch, which shows `message`
  and `notify-images/default.png`; it still skips the popup when the project's window has focus,
  closes an older popup for the same folder, and honours `notify.off`.
- Started as `powershell.exe -NoProfile -ExecutionPolicy Bypass -File <notify.ps1>` with
  `windowsHide`. Measured 2026-11-01 (Node 26 spawning PowerShell 5.1): with `detached: true` the
  script never runs at all, whether stdin is a pipe or a file (dead end). Without it, the script
  gets the payload, and the real popup showed with `windowsHide` (logged `[SessionInboxReminder]`,
  then clicked). Not settled: a child started from this tool's shell died when its Node parent
  exited, but that shell may kill whole process trees, so whether a reminder popup survives a window
  close or reload is a user-test item.
- `SESSION_INBOX_NOTIFY_SCRIPT` overrides the script path (tests only; the GUI tests default it to
  a missing file, so no test shows a real popup).
- No script (to-do #22, 2026-11-03): the first reminder that can't be sent shows one warning per
  window ("reminder not sent, … not found"), with **Turn Off Reminders** (user setting
  `renotifyMinutes` = 0), said again only after the script was found once. Those reminders aren't
  spent: they go out on the first read after a `notify.ps1` turns up. `notify.ps1` isn't shipped; docs/guide.md's
  "Your own popup hook" says what a user's own one gets. GUI test: `renotify-missing.gui.ts`.

## Character picture in the popup (to-do #11, 2026-11-01)

`notify.ps1` shows `~/.claude/hooks/notify-images/<event>.png` (`Stop.png`, `PermissionRequest.png`),
else `default.png` there, left of the text; with neither the popup is text only and 420 px wide,
as before. With a picture it is 524 px wide (the text keeps its width and line count). The picture
is 96 px wide and as tall as its shape: taller than the popup, it is top-aligned and the popup cuts
off the bottom; shorter, it is bottom-aligned. (First version: a 96 px square, bottom-aligned,
shrunk to fit because at 125/150/200% the smallest popup is 1-2 px under `px(96)`, rounded parts,
142 px at 150%, measured; replaced by the taller cut the same day.) Loaded once from bytes (the
file isn't locked), shared by all monitors, disposed after the popups close; a broken file is logged
as `[picture not loaded: ...]` and the popup shows without it.
- `default.png` is cut from the user's `orange-tsundere.png` (832×1216, 1.3 MB): source square
  x 120–720, y 30–630 (head and a bit of neck), saved at 192×192 so it stays sharp up to 200%
  scaling; 91 KB (measured). Tighter (face only) filled the frame with hair; looser made the face small.
  Mirrored (user's choice after the first test): in the original her head turns away from the text.
  Then taller (user's follow-up): source x 120–720, y 30–855, saved at 192×264 (96×132, the 4-line
  popup), 125 KB. Measured render: fills 524×132 at 100% and 786×194 at 150% (picture 198 px, the
  bottom 4 px cut off); 2-line popups show the same head-and-shoulders view as the square did.
- Measured, live run of three fake payloads (21:23): popups 524×96 with the picture and 420×96
  without at 100%; 786×142 and 630×142 at 150%; no errors. Two popups started in the same instant
  landed on one spot (the known limitation in the code, not new).
- Testing tips: a form never shown draws only its background with `DrawToBitmap`; show it
  off-screen first (it never takes focus). `Start-Process -WindowStyle Hidden` still showed the
  popups. To screenshot real popups, call `SetProcessDPIAware` first and use the popup's
  `GetWindowRect`: a DPI-unaware shell gets scaled screen coordinates.
- Not built: a "talking" GIF (needs 2–3 frames of art that don't exist yet; WinForms would play
  a GIF in the same `PictureBox` with no code change, but holding it on one frame would need code).

## Stacked popups fall down (to-do #13, 2026-11-02)

On each 500 ms tick, `ClaudePopup.Fall()` moves a popup down to 8 px (`px(8)`) above the nearest
other folder's popup below it in its column (horizontal overlap, higher `Top`), or to the corner.
It never moves up, and it skips the tick while the cursor is inside any popup's `GetWindowRect`
or inside the span from its own top to the bottom of the spot it would fall to (the process is
per-monitor DPI aware, so `Cursor.Position` uses the same pixels). A newer notification of the same
folder closes the older popups only after its own show, so it takes their slot. Why gravity and
not "lowest free spot": docs/decisions.md.
- Measured, live run of fake `Stop` payloads for folders `fall-a`..`fall-d` (scratch script:
  `GetWindowRect` of each popup, `WM_CLOSE` to one folder's popups, `SetCursorPos` for the guard),
  two monitors at 100% (popups 524×96) and 150% (786×142):
  - `a b c`, close `b`: `c` dropped 104 px at 100% and 154 px at 150% (height + gap), to just
    above `a`, within 1.5 s.
  - Cursor over `a`, close the middle one: the top one stayed; it dropped within 1 s of the cursor
    moving away.
  - `a b c d`, close `b`: `c` and `d` each ended one slot lower, no overlap, within 2 s.
  - After the review fixes: `a c d` stacked, `c` notified again: the new `c` showed in the old
    one's slot, `d` stayed. Cursor in the gap of a closed popup: the one above stayed (logged by a
    debug copy of the script: the guard held while the cursor was in the gap, and the popup fell on
    the next tick after the real mouse moved away).
  - No errors in `notify.log`.
- Testing tips: the real mouse moving during a run moves the cursor the test set, so a guard case
  can look failed; log `Cursor.Position` from a scratch copy of the script to tell. A scratch copy
  whose C# doesn't compile still reaches `Application.Run` with no window and never exits (stop it
  by hand); compile-check the type alone first.

## Install Hooks command (to-do #15, 2026-11-02)
- The build (`npm run bundle`) copies `hooks/session-status.ps1` to `extension/dist/`, which the
  `.vsix` includes (`.vscodeignore`); the extension reads it from `<extensionPath>/dist/`.
- `extension/src/installHooks.ts` does the check and the install; `SESSION_INBOX_CLAUDE_DIR` points it
  at a stand-in `~/.claude/` (unit tests, and every GUI test window, which gets one with the hooks
  installed so it shows no warning).
- Measured: install into a temp `.claude` folder, then the payload test above run against the
  installed copy with `USERPROFILE` set to that temp folder: `waiting`, then `done`.
- The command's message says chats already running may need a restart for new `settings.json`
  entries (estimated, not measured: Claude Code reads hooks when a chat starts). A replaced hook
  file takes effect at once, since every event starts the script anew.

## Sources
- `~/.claude/hooks/notify.ps1` (author's existing hook; comments carry dated measurements).
- Claude Code hooks reference: https://docs.claude.com/en/docs/claude-code/hooks
