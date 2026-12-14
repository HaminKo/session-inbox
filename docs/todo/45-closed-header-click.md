# To do 45: a click on a closed project's header opens its window (small)

User, 2026-12-13: "click on a project that does not have a window open but does have a status should
open up a new vs code window with that project".

## Problem / Goal
Grouped by project, a project with a status and no chat running shows its header
(`PeacefreeWeb · Someday`), maybe a focus row, and a grey **Closed** row. Only the **Closed** row
opens the folder (to-do #28); a click on the header, the row with the project's name, only folds it.

Goal: click `PeacefreeWeb · Someday` → VS Code opens a window with that project's folder. The
arrow in front of the name still folds and unfolds it.

Read from the code and the user's setup, not from something the user said:
- "Click on a project" is taken to mean the header: the user groups by project (has a project order
  and dividers), runs 0.5.0, and every project with a status has a saved folder that exists, so the
  **Closed** row should work for them. First question below.
- The extension knows whether a chat of the project runs, not whether a window is open. A project
  whose window is open with no chat is listed as Closed too; `vscode.openFolder` then focuses that
  window instead of opening a second one, which is fine.

Grouped by state nothing changes: the rows in the **Closed** group already open the folder.

## Read first
- `extension/src/sidebar.ts`: `getTreeItem` (the `group` part: header, `contextValue`), `closedItem`
  (the command the **Closed** row runs), `look` (a header's `item.command` is already part of the
  redraw check, so a project that opens or closes gets redrawn).
- `extension/src/extension.ts`: `openProject` (takes only a `closed` node; says when no folder is
  saved or it's gone), `openWindow`.
- `extension/src/sessionList.ts`: `SessionGroup.closed`, `groupByProject`, `groupFolder`.
- docs/decisions.md 2026-11-01 "A sidebar click opens the folder through VS Code": a click on a
  project header was rejected because it already expands/collapses. This to-do changes that for
  closed projects only; add a new entry that says so.
- VS Code's own code (the installed 1.150.0 `workbench.desktop.main.js`, read 2026-12-13):
  `expandOnlyOnTwistieClick: p => !!p.command || …`, so a row with a command folds only by its
  arrow. Read, not tried out yet.

## Approach
- In `getTreeItem`, when grouped by project and the group has a closed project (`group.closed[0]`,
  so no sessions), give the header the same `command` as its **Closed** row:
  `sessionInbox.openProject` with `{ kind: "closed", project, by }`. Share it with `closedItem`
  rather than writing it twice. `openProject` needs no change.
- Headers of projects with a running chat get no command and keep folding on a click.
- Check that dragging a closed header, its right-click menu and its fold state still work.
- Docs: docs/guide.md ("Click **Closed** to open the project's folder"), CHANGELOG.md (Unreleased),
  docs/decisions.md, and the line on sidebar clicks in CLAUDE.md if the rule needs it.

## Ask the user
1. Is it the header (the row with the project's name) you want to click? Suggested: yes. If the
   **Closed** row under it doesn't open the window for you either, that's a bug to look at first.
2. Only closed projects, or every project header? Suggested: only closed ones, as you asked. With a
   chat running the header has chat rows to click, and folding by a click on the name is handy
   there. Drawback: the same kind of row then does two things, and a click meant to fold a closed
   project opens a window (the arrow is the way to fold it).
   Alternative: a small "open window" button on the header when the mouse is over it. No surprise
   clicks, but one more thing to aim at.
3. Keep the **Closed** row under the header? Suggested: yes. It says why the project is listed, and
   removing it would change more (the count of rows, drops on it, the tests).

## Test
- GUI (`open.gui.ts`, which counts windows): grouped by project, a click on the closed project's
  header opens a window with its folder; a click on its arrow folds it and opens nothing; a click on
  the header of a project with a chat still folds it and opens nothing. The existing test for the
  **Closed** row opens the same folder first, so use a second closed project or run before it.
- GUI (`sidebar.gui.ts`): the existing drag, status and fold tests still pass.
- By hand (installed `.vsix`): click a closed project's name, e.g. one with "Someday": its window
  opens in front.
