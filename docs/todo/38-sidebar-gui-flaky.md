# To do 38: `sidebar.gui.ts` fails now and then (medium)

Asked for by the user on 2026-12-04 ("add the sidebar flaky test to-do"), after a failed GUI test
run during to-do #34.

## Problem / Goal
`sidebar.gui.ts` fails in some runs with the same code, each time with a different symptom.
All measured, all in Claude's runs (details: docs/research/gui-testing.md, "Right-clicks right
after a change" and the 2026-12-02 hang bullet):
- Mark for Later: the mark never shows ("the Later group was ["demo-c","demo-a"]"). 1 of 8 runs
  (to-do #33, 2026-11), 3 of 7 runs (to-do #35, 2026-12-02; 2 full runs, 5 alone).
- Set Project Status…: the Closed group didn't go away and a context menu was still open (the
  2026-12-02 run that hung for hours; the file then passed 10 of 10 alone).
- Set Project Status…: after Set Status Color… had passed, VS Code's command palette (the full
  command list) was open over the sidebar and blocked the "Group by state" click for 30 s. 1 of 5
  runs (to-do #34, 2026-12-03; 1 of 2 full runs, 0 of 3 alone).

One failure also fails the tests after it: the `finally` of "Set Project Status…" puts the
settings and the sample back but not the grouping, so the next 4 tests ran grouped by project and
failed too (2026-12-03).

Goal: the file passes every run, or each failure is explained and no longer takes the next tests
down with it.

- Seen: only in Claude's runs, never by the user.
- Not known: whether the three symptoms share one cause. Ruled out so far: the code under test
  (passing and failing runs had the same code, 2026-12-02 and 2026-12-03).
- Guess, not checked (to-do #33): a tree refresh between the right-click and the menu click leaves
  the command without its row, so it does nothing.

## Read first
- docs/research/gui-testing.md: "Right-clicks right after a change" and the flaky bullets under
  "Setup".
- `extension/test/gui/sidebar.gui.ts`: the helpers `rows`, `waitFor` (~34-60), `groupButton`,
  `menuItem` (~174-183); "Set Project Status…" (~247) with its `choose` and `finally`; "Mark for
  Later" (~372) with `markLater`.

## Approach
- First evidence, no fix yet: on a failed test, save a screenshot of the window (and the open
  quick input / context menu, if any) to a temp folder, then loop the file alone (~10 runs) and
  the full suite (~3 runs) to measure the rate and catch failures.
- Then fix by cause, e.g. wait for the context menu or quick input to be gone before the next
  click, or wait for the tree to settle before a right-click.
- Either way: each test starts from a known state (grouped by state, no menu or quick input open,
  e.g. `Escape` and the grouping reset in a `beforeEach` or each `finally`), so one failure can't
  fail the tests after it.
- No automatic retries: they would hide a real bug in the extension.

## Ask the user
1. If the cause isn't found within the session, is stopping the cascade (step 3 of the Approach)
   plus the screenshots enough to close the to-do? Suggested: yes, with the findings in
   docs/research/gui-testing.md and a Someday to-do for the cause.
2. Do you type or click elsewhere while a GUI test runs? Keys pressed while the test window has
   focus could open the command palette. Suggested: the build session checks whether a failure
   lines up with your activity (the run's times vs. when you were at the PC) before blaming the
   tests.
3. The loops take ~10-15 min with VS Code windows popping up (they can take focus). Suggested:
   Claude runs them in the foreground with a time limit, at a time you're not using the PC.

## Test
- Claude: the loops above before and after the fix (the rate, measured); the full checks with
  `timeout 540 npm run test:gui`.
- User: nothing by hand.
