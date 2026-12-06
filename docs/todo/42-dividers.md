# To do 42: dividers with headers in the sidebar (medium)

User, 2026-12-06, right after testing to-do #40's drag order: "I want to be able to add dividers
with headers."

## Problem / Goal
Grouped by project, the sidebar is one flat list of project headers in the user's own order
(to-do #40). The user wants to split that list into named parts. Example: a divider "Work" above
`session-inbox` and `PeacefreeWeb`, and a divider "Personal" above `sc-map-library`. Dividers
can be added, renamed, removed and dragged like project headers, and are the same in every
window and after a restart.

Open: what a divider is (Ask the user 1). Grouped by state there are no dividers.

## Read first
- `extension/src/projectOrder.ts`: `orderNames`, `orderRank`, `movedOrder` (a dropped row takes
  the target's place; projects not listed come after the listed ones, A-Z).
- `extension/src/sessionList.ts`: `groupSessions`, `groupByProject`, `SessionGroup` (ids
  `project:<key>`).
- `extension/src/sidebar.ts`: `Node`, `getChildren`, `getTreeItem`, `handleDrag`/`handleDrop`,
  `isProjectHeader`, `projectOf`, and `look()` (the redraw-only-on-change check, to-do #39).
- `extension/package.json`: the `sessionInbox.projectOrder` schema (now a list of strings) and the
  `view/item/context` menus.
- docs/decisions.md 2026-12-06 "Projects can be dragged into your own order"; docs/archive/40-drag-order.md.
- `extension/test/gui/sidebar.gui.ts`: the `drag` and `headerNames` helpers and the drag test.
- VS Code API: a tree row can't draw a real line; it has only a label, a description and an icon.

## Approach
Suggested, if Ask 1 is answered "a flat row":
- A divider is a row of its own between project headers, at the same level, not collapsible: its
  text as the label, a line drawn with the description (e.g. `──────`) or a `dash` icon. It
  counts nothing and opens nothing when clicked.
- Stored in `sessionInbox.projectOrder`, mixed with the project names, as an object such as
  `{ "divider": "Work" }`, so its place is just its place in the list and a project can't be
  mistaken for one. `orderNames` and the schema accept both; `movedOrder` moves either kind.
- Right-click a project header: **Add Divider Above…** (an input box for its text). Right-click a
  divider: **Rename Divider…**, **Remove Divider**. A divider is dragged like a header (it takes
  the target's place); a project dropped on a divider takes its place too, so dragged down it
  becomes the first under that divider, dragged up the last above it.
- Unique ids for the tree: by its index among the dividers (two can have the same text).
- **Reset Project Order** also removes the dividers (say so in its title or the guide).

If Ask 1 is answered "a collapsible section": a third tree level (section → project → chats),
which indents every row once more in a narrow sidebar, but lets a whole section be folded away.
Projects outside any section would need a place too.

## Ask the user
1. What is a divider? Suggested: a flat row with its text between project headers (simplest, keeps
   the list at its current indent). Alternative: a collapsible section holding its projects.
2. Where does a new project go (one not in the order yet)? Suggested: at the end, as now, so under
   the last divider. Alternative: above the first divider, apart from the sorted ones.
3. A divider with no project shown under it (none of its projects has a chat running): shown or
   hidden? Suggested: shown, so projects can be dragged under it.
4. Should dividers show grouped by state, or in the tray? Suggested: no, grouped by project only.

## Test
- Claude: unit tests for the order with dividers (a mixed list read from the setting, a divider
  moved, a project dropped on a divider up and down, rename and remove keep the rest, two dividers
  with the same text). A GUI test step: add a divider by right-click, see its row, drag a project
  under it, remove it; `npm run test:gui`; a sidebar screenshot grouped by project.
- User: in the installed `.vsix`, add a divider above a project, drag another project under it,
  then look in a second window: the same.
