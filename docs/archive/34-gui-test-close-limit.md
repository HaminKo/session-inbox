# To do 34: A GUI test whose VS Code won't close fails in seconds instead of hanging (small)

Asked for by the user on 2026-12-02 ("yes add the someday to-do"), after a GUI test run froze for
hours during to-do #32.

## Problem / Goal
On 2026-12-02 a `npm run test:gui` run froze for ~8.7 h. `open.gui.ts` passed all 5 of its tests at
~05:46, but its process never exited; the run went on by itself at 14:26 (cause unknown, around a
Claude Code restart). The likeliest place is `vscode.close()` in its `after` hook (Playwright's
`ElectronApplication.close()` waiting for VS Code to quit), but that is not confirmed. Re-runs of
the same code passed 26/26 in 55 s.

Goal: a VS Code that doesn't close within a time limit is killed and the run carries on (or fails
with a clear message), so a stuck shutdown costs seconds, not hours.

- Seen: once, in a background run by Claude (docs/research/gui-testing.md, the 2026-12-02 bullet).
- Not known: which window or dialog kept VS Code open; whether `close()` or the temp-folder removal
  after it was stuck.

## Read first
- docs/research/gui-testing.md: the 2026-12-02 bullet (the hang) and the earlier "flaky" bullets.
- `extension/test/gui/launch.ts`: `launchVsCode`, its `close` (~86-92), and the start-up failure
  path (~94-98) that already closes and cleans up.
- The `after` hooks in `extension/test/gui/*.gui.ts` (all call `vscode?.close()`).

## Approach
- In `close` (launch.ts): race `started.close()` against a timer (~15 s). On timeout, kill the
  VS Code process tree (`app.process()` gives the main process; `taskkill /T /F /PID` takes its
  children), log one line saying so, then remove the temp folders as now.
- One place, so every test file gets it; no change in the `after` hooks.
- Optional: also print which windows were still open (`app.windows()` titles), to find the cause
  next time.

## Ask the user
1. After a forced kill, should the run pass or fail? Suggested: pass, with a logged warning: the
   tests themselves had passed, and the user only needs to know it happened.
2. Time limit? Suggested: 15 s (a normal close takes well under that; measure it in the build).

## Test
- Claude: measure a normal `close()` time in the full suite; a unit-style check that a fake app
  whose `close()` never resolves is killed after the limit (or a GUI test that blocks closing with a
  dirty editor, if that reproduces a hang); the full checks, with `timeout 540 npm run test:gui`.
- User: nothing by hand; the GUI test runs as before.
