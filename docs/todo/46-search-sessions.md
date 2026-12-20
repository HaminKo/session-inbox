# To do 46: search the sidebar's chats and projects (medium)

Model: Opus (a new command and pick list, small design choices; routine otherwise)

User, 2026-12-20: "add a search for items and a divider that you can insert to better sort items".
The divider half is to-do #47 (dividers already exist since to-do #42).

## Problem / Goal
With many projects and chats, finding one in the sidebar means scrolling and unfolding projects.
The user wants a search. Example: type `inbox` and get the session-inbox project and its chats;
pick one and it opens, like a click on its row.

VS Code's built-in tree find (focus the tree, Ctrl+Alt+F or type) exists, but it matches only row
labels and may skip chats inside folded projects; it isn't enough on its own.

## Read first
- `extension/src/extension.ts`: `openSession` (line ~292) and `openProject` (~316): what a row
  click does; the search reuses them.
- `extension/src/sidebar.ts`: `getChildren`, `getTreeItem`, `rowLabel`, `sessionDescription`,
  `openProjectCommand`: the labels and descriptions the pick list should match the tree with.
- `extension/src/sessionList.ts`: `groupSessions` and the session/project data the tree is built
  from (open, closed and parked projects included).
- `extension/package.json`: `menus` → `view/title` (the `navigation` group holds the grouping
  button) and `commandPalette`.
- `extension/test/gui/sidebar.gui.ts`: how a title-bar button and a pick list are driven.

## Approach
- A command **Search Sessions…** (`sessionInbox.search`) with a `search` codicon in the sidebar's
  title bar (`navigation` group, next to the grouping button), and in the Command Palette.
- It opens a `QuickPick` with one item per chat and one per project, closed and parked ones
  included: label = chat title or project name, description = project (for a chat), detail or
  description = state (Waiting / Your turn / Working / Open / Closed / Later), icon = the row's
  codicon. `matchOnDescription` on, so typing a project name or a state finds its chats.
- Picking an item does what a click on its row does (`openSession` / `openProject`). Nothing
  changes in the tree, so its redraw rules (to-do #39) are untouched.
- Built from the same data as the tree at the moment it opens; it doesn't update live.
- Docs: a line in README.md Features, a section in docs/guide.md, a CHANGELOG line.

## Ask the user
1. Include closed and parked projects? Suggested: yes, so a closed project can be reopened by name.
2. Order of the list before typing? Suggested: the sidebar's order (waiting, your turn, working,
   then the rest), so the top item is the one most likely wanted.
3. A keybinding? Suggested: none by default; the user can bind `sessionInbox.search` themselves.

## Test
- Claude: `npm run lint`, `npm run compile`, `npx tsc --noEmit`, `npm test`; a unit test for
  the items built from a set of statuses (labels, states, closed projects); a GUI step in
  `sidebar.gui.ts`: click the search button, type a project name, pick a chat, check it was opened.
- User: click the magnifier in the sidebar, type part of a project name, pick a chat: its window
  and tab come forward.
