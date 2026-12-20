# VS Code's built-in tree find in the Sessions view

Asked 2026-12-20, after to-do #46 (Search Sessions…): can the sidebar itself be filtered? Before
writing our own filter, VS Code's own tree find was measured. Decision for now: no own filter
(docs/decisions.md 2026-12-20, to-do #46); revisit if the by-project gap below bothers the user.

## Measured (2026-12-20, test VS Code 1.144, three sample chats, scratch Playwright probe)
- `Ctrl+Alt+F` (`list.find`) does nothing unless the Sessions list has keyboard focus. The user
  reported "doesn't work" for this reason. Focus without opening anything: click the empty space
  below the last row (a row click opens its window).
- Claude Code binds `Ctrl+Alt+F` to `claude-vscode.toggleFocusView`, but its `when` excludes
  `listFocus && listSupportsFind`, so it doesn't clash once the list has focus.
- The find box (`.monaco-tree-type-filter`) highlights by default; its funnel toggle ("Filter")
  hides rows that don't match. Setting `workbench.list.defaultFindMode: "filter"` makes filtering
  the default for every tree (not measured here; VS Code's documented setting).
- Grouped by state: filtering `alpha` left `Waiting (1)` and `demo-alpha`. Works well, as chat rows
  carry the project name.
- Grouped by project: filtering `alpha` left only the `demo-alpha` header, its chat hidden (the
  chat row's label is its state, "Waiting"). Filtering `done` left `demo-beta` and its `Done` row.
  So a project-name search hides that project's chats.
- Not measured: chats inside groups that were never expanded (the Open group starts folded).

## If an own filter is built later
- Search Sessions… would get a "filter the sidebar" mode; the tree shows matching chats and
  projects, the view title says what's filtered, a button clears it.
- The badge and status bar keep counting everything.
- Dragging must be off while filtered: `movedOrder` works from the shown projects, so a drop in a
  filtered tree could reorder hidden projects wrongly.
