# To do 37: Fixes from to-do 35's code review (small)

From a code review of to-do #35's diff ("Review the diff first", user 2026-12-03). The user went
through the 9 findings one at a time and took Claude's suggestion on each ("go with your
suggestion"): 4 are fixed here, 5 are left (docs/decisions.md, 2026-12-03). Release 0.3.0 waits for
this to-do.

## Problem / Goal
1. **A closing tab counts as your turn for a moment.** `SessionEnd` runs while the closing process
   still runs, and its `~/.claude/sessions/<pid>.json` goes only when it exits. For that moment
   `onlyLive` sees a running chat with the kept file's session id and counts it as Done (the tray
   too). Also hit: a chat open in two tabs (closing one counts the chat as Done while the other
   works), and `/resume` in the same tab if the process keeps the old session id (not measured).
   Goal: a kept file counts only once a process with its session id started **after** `ended`,
   which is what a restart or a restored tab does.
2. **Other Claude runs fill the status folder.** The hooks are global: every `claude -p` run, CLI
   chat or desktop-app session fires `SessionEnd`, and since #35 each leaves a kept file for 7 days
   that every refresh reads but can never count. Goal: keep the file only for VS Code chats; delete
   it as before #35 for the rest.
3. **An interrupted working chat shows the wrong time.** A `working` file's `timestamp` is its last
   activity (the prompt or the last tool call), but once `SessionEnd` makes it `done` the row reads
   it as "your turn since". Example: a 40-minute build cut off by a restart 39 minutes in shows
   "done · 40 min" and sorts ahead of chats that really waited longer. Goal: a `working` file
   turned `done` gets the end time; `done` and `waiting` keep theirs.
4. **An out-of-date comment.** `later.ts` says "a dormant tab after a restart has no process and no
   file"; since #35 it has a kept file for up to 7 days.

## Read first
- docs/archive/35-your-turn-after-restart.md; docs/decisions.md (2026-12-02 #35 entry and the
  2026-12-03 review entry); docs/research/hooks.md, "Kept at `SessionEnd`".
- `extension/src/statusFolder.ts`: `onlyLive` (~line 123), `isEnded`, `LiveSession.startedAt`
  (already read by `onBackgroundTask`).
- `tray/session-tray.ps1`: `Is-Ended` (~line 66), the live-session reader (~73-85, keeps
  `startedAt`), the `onlyLive` copy (~239). Kept equal by `extension/test/unit/tray.test.ts`.
- `hooks/session-status.ps1`: the `SessionEnd` branch (~line 114).
- `extension/src/later.ts` lines 18-19.
- Tests: `test/unit/statusFolder.test.ts`, `tray.test.ts`, `sessionStatusHook.test.ts` (#35's
  `SessionEnd` tests, ~line 140).

## Approach
1. In `onlyLive` and the tray's copy: a file with `ended` counts only when a live session with its
   id has a numeric `startedAt` later than `Date.parse(ended)`; a file without `ended` as today. Check
   that `Date.parse` and the tray read PowerShell's `ToString('o')` time (7 fraction digits, local
   offset). Measured margin: a restart's chats started ~25 s after the quit (hooks.md).
2. First a real check, before any code: does a hook see `$env:CLAUDE_CODE_ENTRYPOINT`, and what is
   it in a VS Code chat and in a `claude -p` run? (It was `claude-vscode` in a VS Code chat's Bash
   tool shell, 2026-12-03; not checked inside a hook.) If the VS Code value is there: in the
   `SessionEnd` branch keep the file only when it is `claude-vscode`, else delete as before #35. If
   hooks don't get it: drop this part and note it in hooks.md.
3. In the `SessionEnd` branch, when the old state is `working`, set `timestamp` to the end time too.
   Safe for Mark for Later: a working chat has no active mark (a newer hook write ends one).
4. Reword the comment, e.g.: "A mark whose chat has no status file is dropped this long after the
   mark: an open chat has none, and a file SessionEnd kept (to-do #35) is deleted 7 days after its
   chat closed, so "no file" can't tell a closed chat from a dormant tab you'll show later."

One step, ~80 lines with tests. Docs: hooks.md ("Kept at `SessionEnd`"), the #35 decision's rule
lines in CLAUDE.md and docs/decisions.md, CHANGELOG (Unreleased) for the time and the closed-tab
count.

## Ask the user
1. If hooks don't get `CLAUDE_CODE_ENTRYPOINT`, drop part 2, or look for another signal (the
   sessions file's `kind`, which needs the closing process's file to still exist; not measured)?
   Suggested: drop it and note it; the folder settles around 125 files from VS Code chats alone.
2. CLI chats lose their kept file with part 2 (the inbox covers VS Code chats only, docs/todo.md
   Later). Fine? Suggested: yes.

## Test
- Claude: unit tests for `onlyLive` and the tray copy: a kept file counts with a process started
  after `ended`, not with one started before it (the closing process, a second process, a
  same-process `/resume`), not with no `startedAt`; tray parity. Hook tests: `working` → `done` gets
  a new `timestamp`, `done` and `waiting` keep theirs; with part 2, a run whose entrypoint isn't
  `claude-vscode` deletes the file. The full checks and the GUI test.
- User: Install Hooks again. Close a tab with a working chat: the count never goes up. Leave one
  chat Done and one working, restart VS Code: both Done, the working one "Interrupted" with the
  restart's time. With part 2: `claude -p "hi"` in a terminal leaves no file in the status folder.
