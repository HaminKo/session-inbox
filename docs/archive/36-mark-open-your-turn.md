# To do 36: Mark an Open chat as your turn (medium)

Split off to-do #35 on 2026-12-02, the manual half of the user's "automatic but you can manually
override". The other half (a restored Done chat that isn't your turn) is Mark for Later (to-do #33).

## Problem / Goal
Since to-do #35 the status hook keeps a chat's status when VS Code ends it, so after a restart the
chat is Done again by itself. A chat that was your turn still shows as "Open" (not counted) when:
- it was closed before the new hook was installed (once, after the update);
- its tab wasn't shown for over 7 days after a restart (the hook's clean-up removed the file);
- the hook never ran at the end (not measured: whether a crash fires `SessionEnd`; if not, the old
  file stays, so this case shows its last state instead).

Goal: right-click an Open row, **Mark as Your Turn**: it counts as Done until the chat writes a
status. Only worth building if one of the cases above actually happens to the user.

## Read first
- docs/todo/35-your-turn-after-restart.md (or docs/archive/ once finished), docs/decisions.md for #35.
- `extension/src/later.ts`: marks by session id in `.later`, the model for this mark.
- `extension/src/statusFolder.ts`: `openSessions`, `countedAs`.
- `tray/session-tray.ps1`: it lists no Open chats today, so it would need them for a marked one.

## Approach
A mark by session id (a second kind in `.later`, or its own file), held while the chat has no
status file; menu items on Open rows; the row shown as Done with "marked"; the tray learns marked
Open chats (kept equal by `tray.test.ts`); a GUI test step. ~300 lines, likely two steps (extension,
tray).

## Ask the user
1. Has a your-turn chat come back as Open since to-do #35? Suggested: build only if yes.
2. Menu name? Suggested: **Mark as Your Turn** / **Remove Your Turn**.

## Test
- Claude: unit tests for the mark (held while no status file, ended by a write), the tray parity
  test, a GUI step (mark an Open row, badge goes up).
- User: after a restart, mark an Open chat: it counts in the badge, status bar and tray until you
  send it a prompt.
