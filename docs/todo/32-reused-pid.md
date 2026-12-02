# To do 32: "The slide-out bug": a dead chat's leftover file counts as running when its PID is reused (medium)

Found by Claude on 2026-12-02 while answering why a closed window stayed in the inbox (that turned
out to be the hand-set status, by design). The user asked for a to-do "for the slide-out bug".

## Problem / Goal
A chat process can end without removing its `~/.claude/sessions/<pid>.json`. Windows then reuses
the PID for another program, so the process check (`isRunning`: "does a process with this PID
exist?") counts that chat as running.

Example (measured 2026-12-02): `33192.json` belongs to a slide-out chat (`f5189ce0`, started
11-30 03:13, last written 03:23). PID 33192 is now `Discord.exe`, started 11-30 17:47. The same
chat was resumed on 12-01 in a new process (50496), so both files carry the same session id.
Effects, read from the code (not seen in the sidebar yet):
- slide-out gets two "Open" rows while its window is open (`openSessions` makes one per file);
- after the slide-out window closes, one "Open" row stays as long as Discord runs;
- the tray counts it the same way (it copies the rule).

Goal: a `<pid>.json` counts only while the process with that PID is the same process that wrote
the file. A closed chat leaves the inbox, even if its file was left behind.

- Seen by the user: nothing yet; found in the files and the process list.
- Ruled out: the `<pid>.<hash>.key` files that are now next to each `.json` (the reader only takes
  `*.json`); a malformed file switching the check off (all files were valid).
- Measured: `procStart` in the file is the process's start time as a Windows FILETIME string, and
  equals the real start time exactly for live chats (50496, 66976: same value to the 100 ns). For
  33192 it says 11-30 03:13:18, while the real process (Discord) started 17:47:43.

## Read first
- docs/research/hooks.md, "Is the chat still running?" (the 2026-12-02 bullets).
- `extension/src/statusFolder.ts`: `readLiveSessions`, `isRunning` (~59-105), `openSessions`
  (~145-168).
- `extension/src/sessionSource.ts`: `refresh` (~51-69). It runs on every status-file change (every
  tool call of every chat), so it must not start a process each time.
- `tray/session-tray.ps1`: `Read-LiveIds` (~72) and `$runningPids` (~171-178). It already uses
  `Get-Process`, whose `StartTime.ToFileTime()` can be compared with `procStart` directly.
- `extension/test/unit/statusFolder.test.ts`, `tray.test.ts` (keeps the two rules equal).
- docs/decisions.md: leftovers are hidden, never deleted; nothing is hidden when the sessions folder
  can't be read or isn't in the expected format.

## Approach
- Compare `procStart` with the real start time of the process with that PID; a different time
  means the file is a leftover: drop it from `live`.
- Extension: Node has no process start time on Windows, so it needs one lookup (for example a
  single `Get-Process -Id ...` through PowerShell) for PIDs it hasn't checked yet. Cache the
  answer per `pid + procStart`: a process's start time never changes, so each file is looked up
  once, not on every refresh.
- Tray: the same comparison inside `Read-LiveIds`, using the `Get-Process` it already runs.
- Anything unclear keeps today's rule (the PID alone): `procStart` missing or not a number, the
  start time not readable (access denied), or the lookup failing. So a format change never hides a
  live chat.

## Ask the user
1. How should the extension get the start time? Suggested: one PowerShell `Get-Process` call for
   new PIDs only, cached as above; measure its time in the build session.
2. Should a leftover file be deleted? Suggested: no, only hidden, as the decision says.

## Test
- Claude: unit tests with a fake sessions folder and a running PID (the test's own process): right
  `procStart` → counted; wrong `procStart` → hidden; missing or non-number `procStart` → counted.
  The same cases in `tray.test.ts`. A timing check that a refresh with no new PIDs starts no
  process. The full checks.
- User: with the slide-out window open, its chat shows as one row, not two. Close the slide-out
  window: the row goes, and the tray count drops. If `33192.json` or that Discord is gone by then,
  the build session makes a fake leftover file (a running program's PID, an old `procStart`) for
  the test and deletes it afterwards.
