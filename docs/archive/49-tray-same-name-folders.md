Moved to issue #49 on 2026-12-23; this copy is no longer updated.

# To do 49: tray menu names same-named folders like the sidebar (small)

Model: Sonnet (the rule is written down; a PowerShell copy of it)

From to-do #48 (2026-12-20): the sidebar now names chats in same-named folders `name (parent)`, but
the tray menu (`tray/session-tray.ps1`) still shows the plain name, so two worktree copies of one
repo subfolder read the same there.

## Problem / Goal
Tray rows for `…/repo/maps/game` and `…/repo-lane-1/maps/game` both read `game`. Goal: `game (repo)`
and `game (repo-lane-1)`, as in the sidebar.

## Read first
- `extension/src/sessionList.ts` `folderQualifiers`, `qualifiedLabel`.
- `tray/session-tray.ps1` `Session-Label`, `Session-Folder`, the row building (~line 265).
- `extension/test/unit/tray.test.ts` (keeps the tray's rules equal to the extension's).

## Approach
Copy `folderQualifiers` into the script (group rows by plain name, compare normalised folders from
the end) and use it for the row label only; icon and parked lookups stay by plain name.

## Ask the user
- Worth it? Suggested: only if you use the tray with worktree windows.

## Test
- `tray.test.ts`: two same-named folders give the same labels as the extension.
- User: two worktree windows of one repo subfolder show two different names in the tray menu.
