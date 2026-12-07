# To do 43: the redraw GUI test counts indent-guide changes (medium)

User, 2026-12-06, after to-do #42: "add it" (Claude's suggestion: a Bugs me to-do for the failing
redraw test).

## Problem / Goal
`test/gui/redraw.gui.ts` ("working chats' tool calls redraw the sidebar only when a hover's minute
moves on") fails every run since ~18:30 on 2026-12-06: "redrawn by a tool call in the same minute",
8 !== 0. It passed in three full runs the same afternoon (last ~17:45). Goal: find what makes the
tree change after a status write, then fix the cause, or the test if the change isn't a redraw.

Seen (measured in the to-do #42 chat, docs/research/gui-testing.md, "2026-12-06 evening"):
- It fails the same with the code before to-do #42 (HEAD `730a961` bundled from `git archive`),
  so to-do #42 isn't the cause.
- The test VS Code gets a fresh user-data and extensions folder per launch: no state left over.
- A MutationObserver log of the 8 changes: all are `.monaco-tl-indent` removing and re-adding its
  `indent-guide` element (4 pairs: the two chat rows, twice). The rows' text is the same before and
  after, so the extension didn't redraw (a redraw replaces the rows).
- The user hasn't reported anything in real use; only the test fails.

## Read first
- docs/research/gui-testing.md: the `redraw.gui.ts` notes (to-do #39) and the "2026-12-06
  evening" entry.
- `extension/test/gui/redraw.gui.ts`, `extension/test/gui/treeWatch.ts` (`countTreeChanges`,
  `waitForQuietTree`, which watch `.monaco-list-rows` with `subtree: true`).
- `extension/src/sidebar.ts`: `regroup` (sets `view.badge` on every update, changed or not),
  `redraw`, `look`.
- `sidebar.gui.ts`'s `rightClick` waits for a quiet tree with `waitForQuietTree`: indent-guide
  changes could make that wait longer too.
- VS Code's tree re-renders indent guides when its "active nodes" change (focus, selection, a model
  splice); `workbench.tree.renderIndentGuides` (default `onHover`).

## Approach
Find the trigger first, one cheap test each:
1. The extension: `view.badge` is set on every update even when it's the same. Test: set it only
   when it changes, run the test.
2. Window focus: the test window losing or gaining OS focus (other windows in use) changes the
   tree's focus. Test: log `document.hasFocus()` and the tree's focused row around the count.
3. Something in VS Code that changed with the time of day (the afternoon runs passed). Test: the
   same log at another time; compare with the 1.144 tree code for what calls the indent-guide
   render.
Then: fix the cause if it's the extension's; if it's VS Code's own and not a redraw, count only
changes outside `.monaco-tl-indent` in `countTreeChanges` (and the quiet wait), with the reason in
the research file. Don't hide it before the trigger is known.

## Ask the user
1. If the trigger turns out to be VS Code's own (not a redraw), may the test ignore indent-guide
   changes? Suggested: yes, as long as it still fails against a build that always redraws (the
   check from to-do #39).

## Test
- Claude: `redraw.gui.ts` passes three runs in a row; it still fails against a build that always
  redraws; the full `npm run test:gui` passes (32 tests).
- User: nothing by hand, unless the cause is in the extension (then: the sidebar doesn't flicker
  while chats work).
