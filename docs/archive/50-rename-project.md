# To do 50: rename a project's display name in the sidebar (medium)

Model: Opus for the questions and plan (a few design choices still open); Sonnet would do the build
once they are answered.

User, 2026-12-20: "Is there a way to rename items" → "rename a project's display name in the
sidebar".

## Problem / Goal
A project header shows its start folder's leaf (`session-inbox`, `sc-map-library`), and only
dividers can be renamed. Goal: right-click a project header → **Rename…**, type `Session Inbox`, and
the header reads `Session Inbox` in every window, after a restart too. An empty name goes back to
the folder name. The folder itself and everything keyed by it (order, icon, status, focus file)
are untouched.

## Read first
- `extension/src/projectLook.ts`: how `icon`, `status`, `focus` are read from
  `sessionInbox.projects` (keyed by the plain folder name).
- `extension/src/projectSetting.ts` `updateProjects`; the Set Icon… command in
  `extension/src/sidebar.ts` / `extension.ts` and `package.json` (`"title": "Set Icon…"`) as the
  pattern for a new right-click command.
- `extension/src/sidebar.ts` ~line 355-445: header label (`qualifiedLabel`, `withStatus`), state rows
  (`sessionLabel`), closed-project rows; `extension/src/search.ts` (`searchItems`).
- `extension/src/sessionList.ts` `folderQualifiers`, `qualifiedLabel` (same-named folders, to-do #48).
- `extension/src/tray.ts` (writes `.tray-looks`) and `tray/session-tray.ps1`, if the tray takes the
  name too.

## Approach
- A `name` field next to `icon` in `sessionInbox.projects`:
  `{ "session-inbox": { "name": "Session Inbox" } }`, read by a `projectName(looks, label)` in
  projectLook.ts (blank or not a string → none).
- One place turns a project's folder label into its shown name, used by the header, the state-grouped
  rows, closed-project rows and Search Sessions…. Everything else (order, drag, status, icon,
  decorations, `.reveal`, click) keeps using the folder label.
- Rename… opens an input box pre-filled with the current name; empty removes `name` (and the entry if
  nothing else is left in it, as Reset Icon does).
- Tooltip keeps the folder path, so the real folder stays visible.

## Ask the user
- Same-named folders (`game (repo)` / `game (repo-lane-1)`): a name is keyed by the plain folder name,
  like icon and status, so both copies get it. Show `My Game (repo)` / `My Game (repo-lane-1)`?
  Suggested: yes, keep the qualifier.
- Search Sessions…: match the new name and the folder name? Suggested: both.
- Tray menu too? Suggested: no for now (Someday line), it keeps the folder name like popups do.
- Where in the menu: next to Set Icon… / Reset Icon? Suggested: yes, as **Rename…** above Set Icon….

## Test
- Unit: `projectName` (set, blank, missing, wrong type); search matches the shown name.
- GUI (`sidebar.gui.ts`): rename a project, the header shows the new name; rename to empty, back to
  the folder name.
- User: rename a project in one window, the other window's sidebar follows; drag order, icon and
  status stay.

## Answers (user, 2026-12-20)
- Went with the suggestions: shown name sorts A-Z; Search matches both names; tray keeps the folder
  name; Rename… above Set Icon….
- Same-named folders: first built as one shared name; after trying it on three worktree windows the
  user wanted each named on its own (shown without brackets) and dragged on its own. Both built in
  this step (key `name|folder`, docs/decisions.md 2026-12-20).
