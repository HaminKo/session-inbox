# To do 33: Mark a chat for later, so it stops counting until it changes (medium)

First planned and built as "Mark as Seen" (done rows only, ended by a restart); changed the same
day, see Progress. The sections below are the first plan.

Asked for by the user on 2026-12-02: "I want to keep that session open temporarily until something
else finishes", added "as a to-do for later".

## Problem / Goal
A `done` chat counts as your turn until it does something new: it adds 1 to the badge, the status
bar and the tray, and turns its project header green (green outranks blue working, by design). Some
done chats aren't your turn yet, but you still want them open.

Example (2026-12-02, read from the status files): the main sc-map-library chat set up the To do 131
worktree ("The worktree is ready and open in its own VS Code window…") and went `done` at 04:53. The
worktree chat then worked in its own window. The main chat stayed green and counted for 40+ minutes,
although the user meant to come back to it only after the worktree work finished. The same pattern
shows up with every worktree hand-off.

Goal: right-click a done chat → **Mark as Seen**. It stops counting (badge, status bar, tray) and
no longer colours its project header, but stays listed. It comes back by itself as soon as that chat
writes a new status (next prompt, tool call, reply).

What works today and why it's not enough:
- Closing the chat and reopening it from Claude's past conversations: works, but the chat isn't
  at hand.
- Parking the project (hand-set status, to-do #28): stops the count, but for every done chat of
  the project, until cleared by hand; the header icon stays green (it follows the states).

## Read first
- To do 32 is being built in another session and changes `statusFolder.ts`, `tray/session-tray.ps1`
  and their tests: build this one after it, and expect the line numbers below to have moved.
- `extension/src/statusFolder.ts`: `countStates`, `summarize` (~185-210): the `parked` count is the
  model for a `seen` count.
- `extension/src/sessionList.ts`: `groupSessions`, `parkedTest`, `groupByState` (the "Parked" group).
- `extension/src/sidebar.ts`: `urgency` and the header colour (~58, ~237), row icons (~52-57),
  `contextValue` on rows (~256-258; rows grouped by project have none today).
- `extension/package.json`: `view/item/context` menus (~161).
- `extension/src/sessionSource.ts`: `watchFolder` on the whole status folder (~33), so a new file
  there already reaches every window.
- `tray/session-tray.ps1`: `Is-Parked` and the counts (~180-205); `extension/src/tray.ts`
  (`.tray-looks`, a dot-file the status readers skip); `test/unit/tray.test.ts` keeps the two
  counting rules equal.
- docs/decisions.md: the three states, what the inbox counts, to-do #28's parked rule.

## Approach
- Store marks in `~/.claude/session-status/.seen` (no `.json`, so no reader takes it for a status,
  like `.tray-looks`): `{ "<session_id>": "<timestamp of the status that was seen>" }`. A status is
  seen while its `timestamp` still equals the mark, so any new hook write ends it with no clean-up
  step. Entries that no longer match are dropped on the next write.
- Counting: a seen `done` counts apart (like `parked`): not in `needsYou`, shown in the hover.
  Same rule in the tray script, kept equal by `tray.test.ts`.
- Sidebar: the menu item on done rows only (rows *shown* as done: a done with a background task
  already reads as working). A seen row gets a grey check and "seen" in its description; the header
  colour skips it. Grouped by state: a "Seen (N)" group after Working, like "Parked".
- Rejected for now:
  - a `seen` field written into the status file: the hook rewrites the whole file, so the extension
    writing it races with the hook;
  - `globalState`: other windows only see it after a reload;
  - the `sessionInbox.projects` setting: per-chat marks that change hourly don't belong in
    settings.json.

## Ask the user
1. Also for `waiting` chats? Suggested: no, a waiting chat is blocked until you answer.
2. A way to undo (right-click **Mark as Unseen**)? Suggested: yes, it's one more menu item.
3. Grouped by state, where do seen chats go? Suggested: their own "Seen (N)" group after Working.
4. Should a seen chat come back after some time even if nothing changes (say 2 hours)? Suggested:
   no, only when the chat changes; it's still listed, so it isn't lost.

## Test
- Claude: unit tests for the counts (seen done not counted; a new timestamp counts it again; a
  missing or broken `.seen` marks nothing), the same cases in `tray.test.ts`, a GUI test step
  (right-click a done row → Mark as Seen → badge drops and the row turns grey; rewrite its status
  file → counted again). The full checks.
- User: with two windows open, mark a real done chat as seen: the badge, status bar and tray drop by
  one in both windows and the project header loses its green. Send that chat a message: it counts
  again when it's done.

## Progress
- Built in one step (2026-12-02), committed as a check-in: right-click **Mark as Seen** /
  **Mark as Unseen** on a done row; marks in `.seen` by the status's timestamp (`seen.ts`), read on
  every refresh by `SessionSource` (the last good marks kept when the file can't be read); a seen
  done counted apart (`countedAs`), its own "Seen" group after Working, grey check and "seen" in
  its row, header colour grey; the tray's `Read-Seen` / `Is-Seen`; `replaceFile.ts` shared with
  `.tray-looks`. Answers: all suggested ones (no waiting chats, Unseen yes, Seen group after
  Working, no time limit, not from the tray menu).
- Checks passed: lint, compile, tsc, 126 unit tests, GUI test 27/27. Review (code-review, medium):
  3 fixed, 4 left as accepted limits (docs/decisions.md 2026-12-02). One unexplained GUI flake,
  measured once in 8 runs: docs/research/gui-testing.md.
- Changed after the user's first test (2026-12-02): a VS Code restart deleted the status files, so
  every chat became "Open", the marks ended, and Open rows had no menu item. Now **Mark for Later** /
  **Remove from Later** on done and open rows; the mark is the click time and holds while the
  chat's status file is no newer, or there is none (a restart; the chat keeps its session id,
  measured); a mark with no status file is dropped after 30 days. Grey clock, "later", a "Later"
  group after Working (out of Open). Renamed in code too: `later.ts`, `.later`, `Is-Later`.
  Answers: all suggested (rename to Later, no reason text).
- Review (code-review, medium) of the change, all 4 fixed: an ended mark stayed in the file and came
  back after a restart (now the first window that sees the newer status removes it, `pruneLater`);
  the tray dropped all marks for one tick when `.later` couldn't be read (now keeps the last); a
  done chat's mark is its reply time, not the click time; a parked project's done row has no menu
  item.
- Checks passed: lint, tsc, 130 unit tests (one compares sub-ms timestamps between Node and the
  tray), GUI test 28/28 (a new step marks an Open row).
- Open: the user's test with the installed `.vsix` (two windows, the tray, a restart keeps the
  mark, a new message ends it, waiting chats have no menu item). Then finish-step archives this
  to-do.
