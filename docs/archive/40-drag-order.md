# To do 40: drag and drop to rearrange the sidebar (medium)

User, 2026-12-06: "I want to be able to drag and drop my sessions to rearrange them."

## Problem / Goal
The sidebar orders its rows by fixed rules: grouped by state, the oldest first inside each group
(working chats A-Z); grouped by project, the projects A-Z, and inside each one waiting, done,
working, later, open. The user wants their own order, set by dragging rows. Example: grouped by
project, drag `PeacefreeWeb` onto `session-inbox`; `PeacefreeWeb` now comes first, in every window
and after a restart.

Open: what gets dragged (Ask the user 1). Chats come and go (a new chat or a restart gives a new
session id) and move between states; a project stays.

## Read first
- `extension/src/sessionList.ts`: `groupSessions`, `groupByState`, `groupByProject`, `rowOrder`,
  `compareProjects`.
- `extension/src/sidebar.ts`: the constructor (`createTreeView`, ~111), `getChildren`, `regroup`,
  and the redraw-only-on-change check (to-do #39).
- `extension/src/projectLook.ts`: `withEntry`, `statusProjects`; the `sessionInbox.projects` entry
  is an object so that fields such as pinning can be added later (docs/decisions.md 2026-11-02).
- VS Code API: `TreeDragAndDropController` (`createTreeView` option `dragAndDropController`,
  `@types/vscode`). `handleDrop(target, …)` gets only the row dropped on, no above/below position;
  `target` undefined means the empty space (the root).
- docs/decisions.md: 2026-11-01 "Sidebar sorts oldest first inside each state group", 2026-11-01
  "To-do #8 groups by project instead of sorting by name", 2026-12-06 (to-do #39: working rows A-Z
  so the tree doesn't redraw on every tool call).
- docs/research/gui-testing.md: the Playwright mouse drag already used by the screenshots.

## Approach
Suggested, if Ask 1 is answered "project headers":
- A `TreeDragAndDropController` on the Sessions view, with the tree's own mime type
  (`application/vnd.code.tree.<view id in lowercase>`). `handleDrag` lets only project headers
  through (also a closed project's); `handleDrop` on a header puts the dragged project above it, on
  the empty space below the list at the end. Grouped by state nothing can be dragged.
- The order is saved in the user setting, like icon and status, so every window redraws at once
  (`onDidChangeConfiguration`) and it can be edited by hand: either an `order` number per
  `sessionInbox.projects` entry, or one list setting such as `sessionInbox.projectOrder`. Weigh:
  a list is one write per drag and easy to read; numbers keep each project's things in one entry.
- `groupByProject` sorts by the saved order, then `compareProjects`, so the order never depends on
  the order files were read. Names matched ignoring case, like the rest of the setting.
- Right-click **Reset Order** on a header (or a title-bar menu entry) goes back to A-Z.
- If Ask 1 is answered "chats too": a chat order keyed by session id can't live in globalState
  (no change event, so other windows only see it after a reload; docs/decisions.md 2026-11-02); a
  file in `~/.claude/session-status/` like `.later` would, with ids of gone chats dropped after a
  while. It also has to say where a new chat and a chat that changes state go.

## Ask the user
1. What can be dragged? Suggested: project headers, grouped by project; grouped by state, the
   order stays by time and rows can't be dragged. Reason: a project stays put, so the order lasts.
   A chat order needs constant upkeep: each new chat and each state change puts a row somewhere you
   didn't choose, and it replaces "the one that has waited longest comes first".
2. Where does a project with no saved place go (a new one)? Suggested: after the ordered ones,
   A-Z, so a dragged order never shifts.
3. Dropped on a row: above or below it? Suggested: above; the empty space below the list for the
   end.
4. Saved where? Suggested: one list setting (`sessionInbox.projectOrder`), weighed against `order`
   in each `sessionInbox.projects` entry when building.
5. Should the tray menu follow the same order? Suggested: no; it keeps waiting first, then A-Z
   (it would need the order in `.tray-looks`).

## Test
- Claude: first check that a Playwright mouse drag (HTML5 drag events in VS Code's Electron)
  works on a tree row at all, before building on it. Unit tests for the order (saved order, a
  project with no place, names in other case, a closed project, reset). A GUI test step that drags
  one header onto another and checks the order and the saved setting; `npm run test:gui`; a
  sidebar screenshot.
- User: in the installed `.vsix`, drag one project above another, then look in a second window:
  the same order.
