# GUI testing the extension

How the extension's UI is tested in a real VS Code window, and what was measured. Decision:
docs/decisions.md (2026-11-01, "GUI test: Playwright drives a pinned VS Code").

## Setup (to-do #3, 2026-11-01)
- `@vscode/test-electron` (`downloadAndUnzipVSCode`) downloads a pinned VS Code (`1.144.0`, in
  `extension/test/gui/launch.ts`) into `extension/.vscode-test/` (gitignored cache).
- `playwright-core` `_electron.launch()` starts that `Code.exe` with `--disable-extensions`,
  `--extensionDevelopmentPath=extension/`, and a temp `--user-data-dir` / `--extensions-dir`
  (deleted on close). It returns the workbench window as a Playwright `Page`.
- The test (`test/gui/*.gui.ts`, run by `node --test`) reads the real DOM: the status bar item
  has the id `<publisher>.<name>` = `session-inbox.session-inbox`; its label text, the
  `.codicon-inbox` icon, and the hover tooltip (`.monaco-hover`) after a real mouse hover.
- Flaky, 2026-11-02 (to-do #14, measured): `statusbar.gui.ts` "hovering the item shows the
  breakdown" failed 4 runs in a row, also at commit 7d7e81c without the #14 changes (run from a
  separate worktree): the first visible `.monaco-hover` read "Open Folder", another hover, not the
  item's tooltip. ~~Fails every run~~ (wrong): the full suite passed 17/17 later the same day,
  after a VS Code restart. Cause not looked into. Same day `open.gui.ts` timed out once (3 tests, 30 s each) and
  passed the 2 runs after it: flaky, cause unknown.
- A tree redraw just after a hover starts cancels the hover (2026-11-14, to-do #28 B, measured):
  with an extra `source.refresh()` on every change of `sessionInbox.projects` (a second redraw a
  few ms after the sidebar's own), `open.gui.ts` "a closed project's row has its folder and status
  in the hover" failed 2 of 3 runs (its hover starts right after the previous test sets a status).
  Without that refresh: 3 of 3 alone and the full suite passed. So: one redraw per setting change.
- A run hung for ~8.7 h (2026-12-02, to-do #32, measured from process start times and the log):
  `open.gui.ts` passed all 5 tests at ~05:46, then its process didn't exit (most likely in
  `vscode.close()` in `after`; not confirmed). It went on by itself at 14:26, around when the user
  came back and Claude Code restarted (cause unknown). In the rest of that run `sidebar.gui.ts`
  "Set Project Status…" failed (the Closed group didn't go away, and a context menu was still
  open), which made the next test time out on the same menu. The same code passed `sidebar.gui.ts`
  alone 10/10 and the full suite 26/26 (55 s) right after. Run by Claude in the background, the
  hang went unnoticed: run `npm run test:gui` in the foreground with a time limit
  (`timeout 540 npm run test:gui`).
- Since to-do #34 (2026-12-03), a stuck close costs ~16 s, not hours (docs/decisions.md
  2026-12-03). Findings, measured unless marked:
  - Not sleep: the System event log of 2026-12-02 has no sleep or standby event, and uptime at
    12:00 was 156,395 s (~43 h). The session was locked; the first unlock was at 11:31.
  - How Playwright 1.64 closes Electron: `app.quit()` in the main process, then it waits for the
    process's `close` event, which needs the exit **and** every stdio pipe closed. So `close()`
    hangs if VS Code refuses to quit, or (not seen) if a child process keeps the pipe after the
    main process ends. A third possible cause of the 12-02 hang: the `after` hook finished but an
    open handle kept the file's process alive; a scratch test with a leftover `setInterval` hung
    `node --test` until killed, and ended at once with `--test-force-exit`.
  - Normal close: 0.35–0.75 s for the 8 closes of a full run; 1.2 s and 3.3 s for a close 3 s
    after start (still starting up).
  - Repro: a `before-quit` handler that cancels the quit
    (`app.evaluate(({ app }) => app.on("before-quit", (e) => e.preventDefault()))`) makes `close()`
    hang. With the limit it returned after 16.3 s (2 runs): 15 s + ~1.3 s for the window titles and
    `taskkill`; all 9 `Code.exe` processes of that run were gone and the temp folder removed.
  - Dead end: an unsaved untitled file with `files.hotExit: off` didn't block quitting (closed in
    0.2–0.4 s), but no `.tab.dirty` showed, so the typing probably never reached the editor. Not
    pursued; the `before-quit` repro covers it.
  - Every process of a test VS Code (9 `Code.exe`) has its temp `--user-data-dir` in its command
    line; usable to find orphans by command line if the "main process ended, a child held on" case
    is ever seen (not built).
  - The warning reads `WARNING: VS Code didn't close within 15 s; killed its process tree (pid N).
    Windows: "…"`. If it shows up, add a dated bullet here with the file and the window titles.
- Test files are TypeScript run directly by Node 26 (type stripping; no build).
  `extension/test/package.json` sets `"type": "module"` for that folder only. The root
  package.json stays CommonJS because `dist/extension.js` is a CJS bundle. tsconfig gets
  `allowImportingTsExtensions` + `erasableSyntaxOnly` so `tsc` accepts `./launch.ts` imports and
  rejects syntax Node can't strip.

## Measured (2026-11-01, this PC)
- `npm install` of both packages: 3.6 s, node_modules 128 → 145 MB (+17 MB). No browser download
  (`playwright-core` uses VS Code's own Electron).
- VS Code 1.144.0 win32-x64 archive download: 347 MB, once.
- `npm run test:gui`: ~8 s total (compile, launch ~2.5–4.5 s, 2 tests). That's under 15 s, so it
  runs every step.
- Our status bar item appears a few seconds after the window (activation is `onStartupFinished`).
  It was missing at 3 s once and present at 12 s, so the test waits for it, up to 20 s.
- `npm run screenshots`: ~5.6 s. `statusbar.png` 447×42 px (931 bytes); `window.png` 1800×1200 px
  (35 KB). The window is 1200×800 CSS px at 150 % display scaling.
- Token cost (estimate, width × height / 750): statusbar ≈ 25 tokens, window ≈ 2,900 tokens.

## Sidebar (to-do #5 step B, 2026-11-01, VS Code 1.144)
- Activity Bar entry: `.activitybar .action-item` whose `.action-label` has
  `aria-label="Session Inbox - <badge tooltip>"` (e.g. `Session Inbox - 2 sessions need you`). The
  badge number is `.badge-content` inside it, and shows before the view was ever opened.
- The `.badge` div covers the `.action-label` link, so Playwright's click on the link times out
  ("intercepts pointer events"). Click the `.action-item` instead.
- Tree rows: `#workbench\.parts\.sidebar .monaco-list-row` (role `treeitem`), text in
  `.label-name` and `.label-description`, icon `.custom-view-tree-node-item-icon` with
  `codicon-<name>` (`loading~spin` becomes `codicon-loading codicon-modifier-spin`). Rows appear a
  moment after the click: a count taken 1.5 s later in a probe was 0 once, so the test polls.
- A row's `aria-label` is its tooltip when the tooltip is a plain string.
- Empty tree: the `viewsWelcome` text is in `.welcome-view-content`.
- `locator.evaluateAll((el) => ...)` fails lint here: tsconfig has no DOM lib, so `el` is
  unresolved (`no-unsafe-member-access`). Use `locator.all()` with `innerText` / `getAttribute`.
- Measured: `npm run test:gui` 16–25 s for 9 tests (two VS Code launches, one per `.gui.ts` file;
  the first launch took 5.5 s in one run, 12.9 s in the next). Later: 114 s for 26 tests
  (2026-11-16, before release 0.2.1); 58 s and 61 s for 27 tests, 62 s for 28 (2026-12-02, to-do
  #33).
  `sidebar.png` 522×389 px; estimated ≈ 270 tokens. (Out of date since to-do #23: the shot widens
  the sidebar, now 747×389 px, ≈ 390 tokens; see "README pictures" below.)

## Right-clicks right after a change (to-do #33, 2026-12-02, VS Code 1.144)
- A right-click straight after the "Group by state" button can land on the old tree: the row
  matched by text was still the project header, whose menu has no row commands, so the menu-item
  click timed out (30 s). Wait for the regrouped rows first.
- Unexplained, measured: the first Mark as Seen (now Mark for Later) of the step failed once in 8
  runs (the first full run). The right-click and the menu click went through, but no mark showed
  for 5 s. Not seen again in the 7 runs after it; in two that printed `.seen` (now `.later`), it was
  written and matched. Guess, not checked: a tree refresh between the right-click and the menu
  click leaves the command without its row, so it does nothing.
  - 2026-12-02 (to-do #35), measured: failed in 3 of 7 runs of `sidebar.gui.ts` (2 full runs, 5
    alone), more often than before. Always the first `markLater` (line ~382): "the Later group was
    ["demo-c","demo-a"], expected ["Later (1)","demo-d | later · 2 d · Finished"]", so the mark never
    showed. The code under test was the same in a passing and a failing run (only comments changed
    in between), and no sample has the new `ended` field, so not caused by #35. Not fixed there.
  - 2026-12-03 (to-do #34), measured: "Set Project Status…" failed in 1 of 5 runs of
    `sidebar.gui.ts` (the first of 2 full runs; 0 of 3 alone). Another symptom: after Set Status
    Color… had passed, the "Group by state" click was blocked for 30 s by VS Code's command palette
    (the full command list: "Accounts: Manage Accounts", …), so something opened it. The next 4
    tests of the file then failed too (the tree was left grouped by project). Cause unknown; the
    code under test was unchanged (#34 only touched closing).
  - 2026-12-04 (to-do #38), scratch experiment, measured: with a status file rewritten every 250 ms
    (a full redraw each time), Mark for Later worked 40 of 40 times, with the nearest redraw as
    close as 7–19 ms to the click; 10 of 10 with no redraws. ~~So a refresh during the click isn't
    the cause~~ (wrong, same day): the window is only a few ms wide, and random clicks missed it; see
    the next bullet. With a rewrite every 20 ms, `.later` was written 40 of 40 times, but
    the tree showed no change at all while the writes went on (0 of 40 showed the Later group within
    3 s): a steady stream of file events holds the display back until it stops. Not seen outside
    that artificial load. Probably VS Code's refresh debounce, which restarts its wait on every
    event; not checked.
  - 2026-12-04 (to-do #38), scratch experiment, measured: the test window's state doesn't lose the
    mark either. Minimized (`BrowserWindow.minimize()`): 14 of 14 worked, but each Playwright click
    took ~1.4–2.1 s instead of 25–320 ms (probably its stability check waits for animation frames;
    not checked); the tree showed the mark ~230 ms after the menu click, as when restored (~130
    ms). `document.visibilityState` stayed `visible` and `hasFocus()` true while minimized, so
    neither tells a minimized window. Covered by another window of the same app (not focusable,
    shown inactive): 6 of 6, no slowdown. So a locked screen or a minimized test window makes a run
    slower, not wrong (as far as tested).
  - **Cause of the lost Mark for Later, 2026-12-04 (to-do #38), measured.** A redraw of the tree that
    lands during the menu click gives the command no row (`node` undefined), so it does nothing.
    Caught once in `sidebar.gui.ts` with the failure report: `.later` not written, the menu click
    11 ms before a redraw's first DOM change. Then reproduced: one status file write per try, the
    menu click swept from 88 to 280 ms after it (51 tries), with a temporary log line in
    `markLater` (not committed): 2 lost, both logged `node=undefined`, both clicked 10–14 ms before
    the redraw's first DOM change; clicks 14–28 ms before it or 6+ ms after it worked. VS Code's
    extension host drops its row handles on a full refresh until the rows are fetched again
    (~~from memory, not checked~~: checked 2026-12-06 in VS Code's code, to-do #39, below); the
    rows have no `id` (sidebar.ts), but the handle list is cleared either way. In the test, a redraw comes ~120–140 ms after a file write,
    and the previous test's `finally` (settings, files in two folders) can bring several in a row.
    Users can hit it too (every hook write redrew until to-do #39), but none has reported it.
  - Fix in the test (to-do #38): `rightClick` in `sidebar.gui.ts` first waits until the tree's
    rows have had no DOM change for 400 ms (at most 5 s), so the redraws a change brings are over
    before the menu is used. Measured: every redraw shows as DOM changes, even with no visible
    change (25 of 25 status writes replaced the rows' elements; 0 changes with no write), so the
    wait sees them. The waits took 400–654 ms; `sidebar.gui.ts` alone 26.6 s instead of ~21 s.
    Left (estimate, not measured): a 30 s refresh can still land in the few-ms window of one of
    ~12 menu clicks, about 0.2 % of runs. No retries (to-do #38: they would hide a real bug).
  - With the fix, 2026-12-04/05 (to-do #38), measured, the user away from the PC: `sidebar.gui.ts`
    alone 10 of 10 (25–26 s, the first 37 s), the full suite 3 of 3 (29 of 29 tests, 68 s each),
    no failure report and no `WARNING:`. Before, the file failed in about 1 run in 3–8 (3 of 7,
    1 of 8, 1 of 5); 13 passes in a row is good evidence, not proof. The command palette that
    opened by itself (2026-12-03) is still unexplained; the failure report logs keys, so a next
    time shows whether it was typing.
  - Every test of `sidebar.gui.ts` now starts with no menu or quick input open and grouped by state
    (`startClean`), so one failure no longer fails the tests after it. Checked with a test that
    failed on purpose, grouped by project with a menu open: the 5 tests after it passed.
  - A failed test of `sidebar.gui.ts` prints a report (`test/gui/evidence.ts`): a PNG in
    `$env:TEMP\session-inbox-gui-failures\`, the window's state from Electron (minimized, focused,
    visible), `.later`, and a timeline of the test's steps and what the window saw (focus, keys,
    mouse buttons, menus, quick inputs, toasts, tree redraws). A typed character is logged as
    "(a character)", not which one.
  - **Fix in the extension, 2026-12-06 (to-do #39).** Checked in the extension host of VS Code
    1.144 (`out/vs/workbench/api/node/extensionHostProcess.js` in `.vscode-test/`): a full refresh
    (`onDidChangeTreeData` with no element, after a 200 ms debounce) clears the handle → element map
    at once (`_addAllToClear`), and a menu command's row is looked up in that map
    (`getExtensionElement`), so until the window has fetched the rows again the command gets
    `undefined`. The selection and the focused row (`TreeView.activeItem`, a proposed API a released
    extension can't use) are looked up in the same map, so they can't stand in. Refreshing single
    elements clears only their children's handles. The fix: the sidebar redraws only when a row's
    look or the data its commands get changed (`Sidebar.redraw`); a working chat's time and tool
    don't count (the hover shows the time to the minute); working rows are A-Z (they were sorted by
    last activity, which moves with every tool call, so two working chats swapped places). A
    command that still gets no row says "the list changed just as you clicked".
  - Sweep with the fix, 2026-12-06, measured (scratch, not committed; as in #38: right-click Mark
    for Later on a done row, one status write, then a mouse click at the menu item's position):
    writes that change nothing shown (a working chat's tool call in the same minute), clicks 88–280
    ms after the write, 49 tries: 0 lost, 0 redraws by the writes. Writes that change a row (a tool
    call in the next minute), clicks 95–150 ms after the write, 49 tries: 4 lost, all 4 with the
    message. They came 12–42 ms before the redraw's first DOM change, while clicks 7–22 ms before
    it worked, so where the gap falls varies from redraw to redraw.
  - `redraw.gui.ts` (to-do #39): a VS Code of its own with only working chats, which show no age, so
    the 30 s tick has nothing to redraw while it counts. Two chats' tool calls in the same minute
    give 0 DOM changes in 1.5 s each; one in the next minute redraws. Checked that it fails against
    a build that always redraws and against the old order by last activity. The full suite: 30
    tests, 86 s and 89 s in two passing runs (68 s for 29 tests in #38); the new test ~8.5 s.
  - 2026-12-06 evening, measured (to-do #42 chat): `redraw.gui.ts` failed every run from ~18:30
    ("redrawn by a tool call in the same minute", 8 !== 0), after passing in three full runs the
    same afternoon (last ~17:45). ~~It fails the same with the last commit's code (HEAD bundled from
    `git archive`), so to-do #42 isn't the cause~~ (wrong: that check kept to-do #42's
    `package.json`, and the cause is in it; see the next entry); the test VS Code gets a fresh
    user-data folder each launch, so no state is left over. A MutationObserver log of the 8 changes:
    all are `.monaco-tl-indent` removing and re-adding its `indent-guide` element (4 pairs, the two
    chat rows twice); the row texts are the same before and after, so the extension didn't redraw
    (a redraw replaces the rows). ~~VS Code re-renders indent guides when its "active nodes" change
    (focus, selection, a model splice).~~ (Not this: see the next entry.)
  - **Cause, 2026-12-06 ~21:50 (to-do #43), measured.** Not the status write: VS Code re-renders
    every row when a context key that the rows' menus (`view/item/context`) use changes. To-do #42
    put `config.sessionInbox.dividerStyle` into two of those `when` clauses. A *default*
    configuration change (source `DEFAULT`) makes VS Code drop every cached `config.*` context key
    and report them all as changed (`workbench.desktop.main.js` of 1.144, the config-aware context
    container), and the tree view's renderer then re-renders all its rows (`onDidChangeMenuContext`
    → `tree.rerender(element)`, a list splice of the same element). The list reuses the row's DOM
    and the label skips equal text, so only the indent guides change (`_renderIndentGuides` clears
    and re-adds them unconditionally). Seen by wrapping `Node.prototype.appendChild` in the page
    and logging the stack: `_refreshAvailableProfilesNow` (the terminal-profile detection) →
    `updateConfigurations` → `onDefaultConfigurationChanged` → `onDidChangeContext` → `rerender`.
    With no status write at all, 2 of 2 launches re-rendered the rows twice, 0.5–0.7 s after the
    test's 400 ms quiet wait ended (~3.6–3.8 s after the window loaded; one from the terminal
    profiles, one from another default change). With the two `config.` terms taken out of
    `package.json` (temporarily): 0 re-renders after the quiet wait in 2 of 2. Whether the test
    fails depends on when that startup work ends (one run at 21:45 passed, the next five failed),
    which is why it looked like the time of day.
  - Fix (to-do #43, docs/decisions.md): the style is in the divider row's `contextValue`, no
    `config.` key in a row menu (a unit test checks it). Measured after the fix: `redraw.gui.ts`
    passed 3 of 3 in a row, and still failed against a build that always redraws (temporary).
  - Divider test flake, 2026-12-06 ~22:30, measured, not caused by the fix: `sidebar.gui.ts`
    "grouped by project, a divider added…" timed out right-clicking demo-d's header after
    **Show Dividers in One Row**: `<div class="hover-contents">C:/projects/demo-c↵Working, last
    activity …</div> … intercepts pointer events` (Playwright log; the failure picture shows that
    hover over the header). The menu item's place leaves the mouse resting over demo-c's Working
    row once the menu closes and the rows move up, so that row's hover opens below it and covers
    the next target; Playwright retries the click without moving the mouse, so it never goes away.
    With the committed code of to-do #42 (before the fix): 2 of 3 runs of `sidebar.gui.ts`
    failed so; with the fix: 4 of 5 (one of them in the full suite). Fixed (to-do #43, user
    agreed): `rightClick` first moves the mouse to (0, 0), off the tree, as `open.gui.ts` already
    did before a click; the hover closes and the click goes through. Measured: `sidebar.gui.ts`
    passed 3 of 3, then the full suite 32 of 32 (88 s).
  - 2026-12-06, measured: `statusbar.gui.ts` "hovering the item shows the breakdown" failed in 1 of
    3 full runs (no `.monaco-hover` within 5 s); to-do #39 didn't change that file's code, and the
    runs before and after passed. Cause not looked into (see 2026-11-02 above).
- A group that empties and comes back is drawn in its starting state: "Open" returns collapsed
  after its only row went to "Later" and back, even if it was expanded before. Expand it again.

## A click on a foldable row with a command (to-do #45, 2026-12-13, VS Code 1.144)
- A `TreeItem` that can fold and has a `command`: a click on its label runs the command and doesn't
  fold it; a click on its arrow (`.monaco-tl-twistie`) folds it and doesn't run the command; a drag
  and a right-click don't run it either (measured, `open.gui.ts`). Without a command a click
  anywhere on the row folds it. In VS Code's code: `expandOnlyOnTwistieClick: p => !!p.command || …`.
- Playwright's `locator.dragTo` is enough for a drag between two rows here too.

## Dragging tree rows (to-do #40, 2026-12-06, VS Code 1.144)
- A Playwright mouse drag between two tree rows (`mouse.move` to the centre of the first,
  `down`, `move` to the centre of the second in 10 steps, `up`) starts VS Code's own tree drag and
  drop (HTML5 drag events) in the Electron window and reaches the extension's
  `TreeDragAndDropController.handleDrop` with the row dropped on. It worked at the first try, two
  drags per run, no synthetic `DragEvent` needed (helper `drag` in `sidebar.gui.ts`).
- The dragged rows reach `handleDrop` because `handleDrag` sets them under the tree's own mime
  type (`application/vnd.code.tree.sessioninbox.sessions`), as in VS Code's tree-view sample;
  `handleDrop` still checks that what comes back is a project header.
- Found while adding the test: `groupBy` in `sidebar.gui.ts` returned right after its click,
  before VS Code swapped the title-bar button. The next test's `startClean` then still found
  "Group by state", clicked it, and the button was taken away under the click ("element was
  detached from the DOM", 30 s timeout). `groupBy` now waits until the other button shows; the
  separate waits after it were dropped.
- Dividers (to-do #42): a divider is a top-level row with no twistie, so `projectHeader` (rows with
  a collapsible twistie) skips it; `topNames` reads every `aria-level="1"` row, headers and
  dividers. Dragging a divider and dropping onto one work like headers, first try. The dividers
  test needs demo-d, which an earlier test adds, so it can't run alone with
  `--test-name-pattern`; run the whole file.
- The look was checked once with a temporary `locator(sideBar).screenshot(...)` line in the test
  (removed after): the divider text starts where the project icons start, and the `─` line in the
  description ends in "…" where VS Code cuts it to the view's width; there is no way to avoid that.
- What a divider row can look like, measured in screenshots (2026-12-06, VS Code 1.144, dark theme;
  throwaway variants, reverted). The user found the first look too close to the rows under it.
  - A heavy line `━` draws the same thin line as `─` in VS Code's font: no thicker line. A row
    can't be taller or bold; `TreeItemLabel.highlights` draws a search-match box, not bold text.
  - A file decoration's colour (the project-status technique) colours the label, and the
    description too (seen green; once it looked grey). Putting the line in the label (`── Work ──…`)
    gives it full brightness and the colour for sure.
  - A `resourceUri` with no `iconPath` gets the file icon theme's file icon (a "≡"). The `blank`
    codicon (in 1.144's codicon list) prevents it; the text then starts where project names start,
    one icon further right than a row with no icon.
  - A line on both sides of the text, in the label, stands out most from the rows under it.
  - "A line above and below" (the user's idea) can only be three rows: a line row, the text row,
    a line row (a row holds one line of text). Rendered: it reads clearly as a section header, at
    three times the height. A one-row overline/underline made of combining characters (U+0305,
    U+0332) was tried too but a hover box covered it in the picture; not pursued, as it changes the
    characters of the text.
  - "The line doesn't go all the way left" (the user, after testing): every top-level row keeps the
    arrow (twistie) column, also a row that can't fold, so nothing can be drawn there. The farthest
    left a divider can start is the icon column, and only with no icon. A coloured divider needs an
    icon (its `resourceUri` would get the file icon otherwise). Line-shaped codicons in that slot
    (`chrome-minimize`, `remove`, `dash`; `horizontal-rule` draws "HR") reach the icon column but
    leave a visible gap before the label's line. Built that way at the user's request
    ("make sure the lines extend all the way left"): a plain divider's line starts at the icon
    column with no icon; a coloured one-row divider reads `– Work ───` (the icon is the line before
    the text); a coloured three-row line row starts with the icon's short piece, a few pixels
    higher than the label's line, then a small gap.

## README pictures (to-do #23, 2026-11-03, VS Code 1.144)
- `docs/images/statusbar.png` and `docs/images/sidebar.png` are copies of
  `npm run screenshots -- statusbar sidebar`, unedited (docs/decisions.md 2026-11-03).
- At VS Code's default sidebar width the waiting row's message is cut to "Needs permis…". The
  `sidebar` shot widens it: a Playwright mouse drag from the sidebar's right edge
  (`x + width`, its sash) 150 CSS px to the right (`mouse.down`, `move` in 5 steps, `up`). It works
  at the first try; the shot throws if the sidebar didn't grow by at least 100 px. Each launch has
  its own temp `--user-data-dir`, so the width doesn't carry over to the GUI test.
- VS Code's problems counter (`⊗ 0 ⚠ 0`, `[id="status.problems"]`) sits right of our item and is
  drawn a moment later: in the first take it was there, in the next not yet. The `statusbar` shot
  now waits for it, so it is always in the picture. The crop is `item + 150 px` either way.
- The working row's spinner made two sidebar takes differ; `screenshot({ animations: "disabled" })`
  stops it at its first frame. Measured after both fixes: two takes in a row are byte-identical
  (`cmp`), for both PNGs.
- Measured: `sidebar.png` 747×389 px (8.2 KB, ≈ 390 tokens estimated); `statusbar.png` 410×42 px
  (1.2 KB).
- Both PNGs hold only `IHDR`, `IDAT`, `IEND` chunks: no text or EXIF metadata.
- A VS Code bump in `launch.ts` may change the pictures: re-take them and compare.

## Row clicks and windows (to-do #6, 2026-11-01, VS Code 1.144)
- `launchVsCode(env, folder)` opens a folder in the test window. Window titles come from the main
  process: `app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.getTitle()))`
  (Electron's types aren't installed: type the argument by hand).
- Dead end: `.label-name:text-is("demo-other")` never matches a tree row's label (measured: count 0
  while `innerText` is exactly `demo-other`); `filter({ hasText: "demo-other" })` works.

## Dead end: `ELECTRON_RUN_AS_NODE`
The first launch failed with "Process failed to launch!". Running with `DEBUG=pw:browser*` showed
`Code.exe: bad option: --disable-extensions` (and the same for every VS Code flag). A shell inside
VS Code (terminal, task, Claude) inherits `ELECTRON_RUN_AS_NODE=1`, so Code.exe ran as plain
Node. Fix: `launch.ts` passes `env` without that variable. Playwright's own `--inspect=0` /
`--remote-debugging-port=0` flags work with VS Code 1.144, so the `connectOverCDP` fallback wasn't
needed.

## Failure shown on purpose
With `item.text` changed to `"$(inbox) Session Inbx"`, the test failed with
`AssertionError: status bar item text was "Session Inbx"`. The source was restored afterwards.

## Sources
- https://github.com/microsoft/vscode-test (`downloadAndUnzipVSCode`)
- https://playwright.dev/docs/api/class-electron
- VS Code's own smoke tests drive the workbench with Playwright (microsoft/vscode, `test/automation`).
