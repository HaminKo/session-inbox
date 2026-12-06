# To do 39: a sidebar menu click during a redraw does nothing (medium)

Found in to-do #38 on 2026-12-04; the user agreed to a Someday to-do for it ("go with your
suggestions", to the question whether to fix the lost click in the test or in the extension).

## Problem / Goal
A right-click menu command on a sidebar row (Mark for Later, Remove from Later, Mark as Your Turn,
Remove Your Turn, Set Project Status…, Set Status Color…, Clear Project Status, Set Icon…, Reset
Icon) silently does nothing when a tree redraw lands in the few ms around the menu click: the
command gets `node` undefined and returns.

- Measured (to-do #38): one status file write per try, the menu click swept from 88 to 280 ms after
  it, 51 tries: 2 lost, both with `node=undefined`, both 10–14 ms before the redraw's first DOM
  change. Details: docs/research/gui-testing.md, "Cause of the lost Mark for Later".
- Every hook write redraws the whole tree (sidebar.ts `update` → `regroup` → `changed.fire`, even
  when nothing changed), so with busy chats a user's menu click can land in that window.
- Seen: only in the GUI test, never by the user. The GUI test works around it (a quiet tree before
  each right-click, to-do #38).

Goal: a menu click always acts on the row it was opened on, or says it couldn't.

## Read first
- docs/research/gui-testing.md: "Cause of the lost Mark for Later" and the bullets around it.
- `extension/src/sidebar.ts`: `update`, `regroup` (~207, ~131), `getTreeItem` (rows have no `id`).
- `extension/src/extension.ts`: `markLater`, `markYourTurnRow` (~306, ~319); `projectStatus.ts`
  `projectOf`; `sidebar.ts` `pickProjectIcon`. Each returns silently on an undefined `node`.

## Approach
Options to weigh:
- (a) Fewer redraws: fire `changed` only when what the tree shows changed (groups, labels,
  descriptions, icons, context values), compared with the last draw. The 30 s tick still redraws
  when an age text moves on. Also helps the hover that a redraw cancels (gui-testing.md, 2026-11-14).
- (b) When `node` is undefined, fall back to the row VS Code has focused or selected, if the API
  gives it reliably at that moment (to be checked; after a refresh it may be empty too).
- (c) At least say so: "The list changed under the click; try again."

## Ask the user
1. Which option? Suggested: (a), plus (c) for what (a) can't prevent; (b) only if a check shows
   VS Code gives the right-clicked row reliably.
2. Keep the GUI test's quiet wait before right-clicks after the fix? Suggested: keep it; it also
   guards against a right-click landing on the old tree.

## Test
- Claude: the to-do #38 sweep (a status write, then the menu click swept 88–280 ms after it, as a
  scratch GUI test) loses 0 clicks; unit test for "no redraw when nothing changed" if (a);
  `npm run test:gui`.
- User: nothing by hand.

## Progress
- 2026-12-06, built in one step and done (nothing to test by hand). Answers: (a) + (c), (b) not
  possible (checked in VS Code's code); the GUI test keeps its quiet wait. Added after the review:
  working rows A-Z, as sorting them by last activity reordered (and redrew) on every tool call.
  Details and measurements: docs/decisions.md 2026-12-06, docs/research/gui-testing.md.
