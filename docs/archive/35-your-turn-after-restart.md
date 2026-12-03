# To do 35: A chat that was your turn stays your turn after a VS Code restart (medium)

Asked for by the user on 2026-12-02: "Mark an Open chat as your turn after an unexpected VS Code
restart, so it counts as Done again until it does something new."

## Problem / Goal
A VS Code restart (an update, a crash, Reload Window, a quit) ends every chat's process, and the
status hook deletes the chat's status file on `SessionEnd`. When VS Code comes back, each restored
chat gets a new process with the same session id but no status file, so it shows as "Open" and isn't
counted, until its next prompt. A chat that was Done (your turn) before the restart looks like every
other chat: you have to remember which ones still needed you.

Example: to-do #33's test (2026-12-02): after a full quit and restart, the building chat's status
file was gone and it was "Open" until its next prompt (docs/research/hooks.md, "A restored chat
keeps its session id").

Goal: a chat that was your turn before the restart counts as Done again after it, and stops being
Done as soon as it does something new (a prompt, a tool call, a reply).

## Read first
- `hooks/session-status.ps1`: the `SessionEnd` branch (~34) deletes the file; the write at the end
  (~150-175, temp file + `File.Replace`).
- `extension/src/statusFolder.ts`: `onlyLive` (a status file counts while a running
  `~/.claude/sessions/<pid>.json` has its `session_id`, nothing else), `openSessions` (open rows),
  `backgroundAsWorking` (a restart ends the background wait).
- `extension/src/later.ts`: marks by session id in `.later`, the model for a manual mark.
- `extension/test/unit/sessionStatusHook.test.ts`: runs the hook with `USERPROFILE` in a temp folder.
- docs/research/hooks.md: `SessionEnd`, "Leftover files", "Not every restored tab gets a process".
- docs/decisions.md: leftovers are hidden, never deleted (to-do #10); Mark for Later (to-do #33).

## Approach
Two ways were offered; the user chose A, with the suggested answers below (2026-12-02), and the
manual override split into two halves: a restored Done that isn't your turn is Mark for Later
(to-do #33, works as is); an Open chat that is your turn is to-do #36 (Someday).

Found while building: with no `~/.claude/sessions` to check against, the readers show every status
file (to-do #10's safe fallback), which would now count a week of closed chats as Done. So a file
with `ended` counts only when a running chat proves it was restored: hidden when that can't be told
(`onlyLive` and the tray's copy).

**A. Automatic (chosen):** on `SessionEnd` the hook keeps a `done` status file instead of
deleting it, adding `ended` (the time). A status file is matched to a running chat by session id
only, so after the restart the restored chat's new process makes it count as Done again with its
old message and time, in the extension and the tray, with no change to either. Any new hook write
replaces the file without `ended`. A chat you close on purpose keeps its file too, hidden because no
process runs it.
- `working` and `waiting` at `SessionEnd`: the reply or the question died with the process, so the
  chat waits for you after the restart. Kept as `done` with a message saying it was interrupted.
- Clean-up, since closed chats now leave files (~18 chats a day, measured from transcript dates):
  at each `SessionEnd` the hook deletes files it ended more than 7 days ago whose session id no
  `~/.claude/sessions/*.json` names; nothing when that folder is missing or empty.
- Needs Install Hooks once after the update (the installed hook then "differs").

**B. Manual (as first asked):** right-click an Open row, **Mark as Your Turn**: a mark by session id
(like `.later`) makes the open chat count as Done until it writes a status. Needs a new marks kind,
menu items, the sidebar look, and the tray learning about open chats (it lists none today), plus a
GUI test step: ~300 lines, likely two steps.

## Ask the user
1. Automatic (A) or manual (B)? Suggested: A, no clicking and no remembering; B only if you want to
   choose per chat.
2. (A) Also a chat that was working or waiting when it ended? Suggested: yes, as Done "interrupted".
3. (A) Clean-up: delete files the hook ended more than 7 days ago whose chat isn't running?
   Suggested: yes, only files with `ended`; this narrows "leftovers are never deleted" to files the
   hook didn't end.
4. (A) A closed chat reopened from Claude's history comes back as Done (not Open) until its next
   prompt. OK? Suggested: yes, it was your turn when you closed it.

## Test
- Claude: unit tests on the hook (`sessionStatusHook.test.ts`): `SessionEnd` on done keeps the file
  with `ended` and the same `timestamp`; working/waiting become done; a new event drops `ended`; the
  clean-up deletes only old ended files of chats not running, and nothing without a sessions
  folder. A reader test: a kept file with a live session counts as done. The full checks.
- User: install the hooks again, leave one chat Done and one working, quit VS Code and start it
  again: both count as Done (the second "interrupted"). Send the first a prompt: it turns Working.
  The popups still fire.

## Progress
- Built in one step (2026-12-02): `SessionEnd` keeps the file as done with `ended` (working/waiting:
  "Interrupted", cut to 140 characters), deletes it after `/clear` or when broken, leaves one it
  can't read; the clean-up of kept files over 7 days old (`Remove-OldEnded`); the readers hide kept
  files when running chats can't be told (`isEnded` in `onlyLive`, the tray's `Is-Ended`). The
  hook's write moved into `Save-Status`, the 140-character cut into `Limit-Line` (no change).
  Answers: all suggested ones; the manual override split into Mark for Later (exists) and to-do #36.
- Review (code-review, high), 6 findings, all fixed: `/clear` deletes as before; the clean-up parses
  every sessions file and stops on one mid-write; it re-checks a file's write time before deleting;
  a file held open is retried, then left; the interrupted message is cut. The `SessionEnd` time
  limit at a quit with many chats is left to the user's test (docs/research/hooks.md).
- Checks: lint, tsc, 137 unit tests passed; `npm run package` built the `.vsix`. GUI test 28/28
  before the review fixes, 27/28 after: the known Mark for Later flake (3 of 7 sidebar runs today,
  docs/research/gui-testing.md), not caused by this to-do.
- User's test, two real restarts (2026-12-02/03; details in docs/research/hooks.md, "Kept at
  `SessionEnd`"): the first ran without Install Hooks (old hook, files deleted). With the new hook:
  done chats came back with `ended` and counted as Done; a chat waiting on a question became done
  "Interrupted: Has a question: ..."; 4 chats at one quit all got `ended` within 1 s. One chat done
  with a background task got no `ended` at the quit (one sample, cause not told apart; its done
  state stayed, so it still counted).
- Tested by the user (2026-12-03), the sidebar part too: restored rows Done and counted, Mark for
  Later on one, a prompt turns one Working and its popup fires, a closed tab disappears. Final
  checks: lint, tsc, 137 unit tests, GUI test 28/28.
