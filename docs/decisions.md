# Decisions

Newest first. Each entry: the date and decision as the heading; then the reason, who decided, and
what was rejected and why.

## 2026-12-23 — To-dos are GitHub issues on a Projects board
- Decision: docs/todo.md and docs/todo/ are gone. Every to-do is an issue in this repo with the same
  number (#N = To do N), on a private board; rules in docs/tracker.md. The nine "Later" ideas are
  issues #52 to #60, label `someday`. Decisions and research stay in git. An issue closes only when
  the user pushes a commit that says "Fixes #N", written after the user's test.
- Reason: one way to track work in all the user's projects, which the user's assistant can also
  read and update; the list file no longer changes with nearly every commit (measured in another of
  the user's projects, which moved first).
- The Tracker line in CLAUDE.md says "this repo" instead of the repo's full name: the owner is the
  GitHub login, which stays out of tracked files. `tracker.py` reads it from the git remote.
- Drawbacks, accepted: the issues are public, like the repo (the board isn't), so nothing private
  goes into them. This project's own "Where a project stands" row is gone, since it reads
  docs/todo.md; the feature itself is unchanged (issue #51 would read GitHub).
- Decided by: the user approved moving all projects, public ones too, and "this repo" in the Tracker
  line. Claude chose the details while the user slept: #51 is `on-hold` until the row is missed, #49
  is plain Backlog, no area labels, no "Public release" milestone yet (the old list's items were all
  done).
- Rejected: keeping the list in files; renumbering; keeping "Later" in a docs file; the login in
  the Tracker line.

## 2026-12-20 — A project can have its own name, shown and sorted by it (to-do #50)
- Decision: right-click a project header → **Rename…** saves `name` in its `sessionInbox.projects`
  entry, keyed by the folder name like `icon` and `status`. On a header of same-named folders (one
  with a qualifier), or a folder that already has its own name, it saves under the key
  `name|folder` (`copyKey`: the path with `/`, lowercase) instead; that folder's own name wins and
  is shown without the qualifier. The project order uses the same key for such a copy, so each copy
  is dragged on its own, and keeps that entry after its twins close (review finding); a copy with
  no entry of its own takes its plain name's place (so orders saved before keep working), and dragging one copy writes the others just above that name, where
  they were drawn. The header, the rows grouped by state, Closed rows and Search Sessions… show the
  name. A-Z order (projects, working rows and Closed grouped by state) goes by the shown name, ties
  by the folder name. Status, icon, focus file, decorations and clicks stay by folder name. Search
  puts the folder name in a renamed item's description, so it finds both. An empty name, or the
  folder name itself, removes the field. The tray menu and popups keep the folder name.
- Reason: the user asked to rename items; only dividers could be renamed. Sorting by the folder
  name would put a renamed project in an unexpected place, which reads as a bug. The first build
  shared one name across same-named folders (Claude's suggestion); the user tried it on three
  worktree windows and wanted each named, and dragged, on its own.
- Decided by: the user, on Claude's suggestions.
- Rejected: renaming chats (they have no name of their own; Claude's tab title isn't read by the
  extension, so a name set here wouldn't match the tab); one shared name for same-named folders
  (tried first, see Reason; a lane's name now stays when the lane folder is reused for other work,
  accepted by the user); a separate `names` map inside the entry (a `name|folder` key is the same
  key the order uses); the tray now (its rules are a PowerShell copy; would
  be a small Someday to-do if wanted); keying order and status by the new name (a rename would
  lose them).

## 2026-12-20 — Same-named folders are a project each, named `name (parent)` (to-do #48)
- Decision: when two running chats' start folders (`project_dir`, compared ignoring slashes and
  case) share a name, each folder is its own project, shown as `name (qualifier)`: the first parent
  folder, counting up from the name, where those folders don't all agree. Unique names are
  unchanged, also their tree id (`project:<name>`; a qualified one is `project:<name>|<folder>`).
  `SessionGroup.label` stays the plain name and settings (`projectOrder`, `sessionInbox.projects`:
  icon, status, focus path) are looked up by it, so they apply to every copy and dragging one copy
  moves all (dragging and names are per copy since to-do #50, see above). The focus row is read per folder, so each copy shows its own `docs/todo.md`. Same
  names on rows grouped by state and in Search Sessions…. No hook change.
- Reason: the user's StarCraft windows open `maps/starcraft-survivors` inside the repo and two
  worktrees (`sc4j-scr-maps`, `-lane-1`, `-lane-2`, measured in the status folder 2026-12-20); all
  chats merged under one header with identical rows. The 2026-11-01 rule "a worktree is its own
  project" assumed a worktree's folder has its own name, true only when the worktree root is opened.
- Decided by: the user, on Claude's suggestions.
- Rejected: `name · parent` (the ` · ` already separates a hand-set status); settings per folder
  (worktree lanes are reused temporary folders, so they'd keep going stale); a hook change (the full
  path was already in every status file); the tray now (its rules are a PowerShell copy; Someday
  to-do #49). Closed projects stay one entry under the plain name (saved with one folder). Where
  the differing part is itself shared (three or more folders), the folders above it are added until
  each is unique (`a/repo`, `b/repo`; review finding).

## 2026-12-20 — Search is a pick list built when it opens, not a tree filter (to-do #46)
- Decision: **Search Sessions…** (`sessionInbox.search`, a `$(search)` button left of the grouping
  button, also in the palette) opens a `QuickPick` with one item per chat (sidebar state order) and
  one per project (project order, closed ones included), built from the sidebar's data when it
  opens. A chat item: project name (with its status), state word + worktree + age, message as the
  detail; matching on all three. Picking does what a row click does; a project with chats running
  brings its window up without picking a tab. No default keybinding.
- Reason: chats inside folded projects are found too, and the tree and its redraw rules (to-do #39)
  stay untouched. Chats have no title in the status data, so the message is the only text that
  tells two chats of one project apart.
- Who: the user ("go with your suggestions").
- Rejected: VS Code's built-in tree find (matches row labels only, may skip folded rows); filtering
  the tree itself (redraws, and a second state to keep in step); items for closed projects only
  (a running project's window couldn't be brought up by name).

## 2026-12-13 — A click on a closed project's header opens its folder (to-do #45)
- Decision: grouped by project, the header of a closed project (a status, no chat running) runs the
  same command as its **Closed** row (`sessionInbox.openProject`). VS Code then folds that header by
  its arrow only. Headers of projects with a running chat get no command and fold on a click as
  before. This changes the 2026-11-01 rule (to-do #6) that project headers only expand/collapse,
  for closed projects only. The **Closed** row stays: it says why the project is listed.
- Reason: the name is what you aim at; the **Closed** row under it opened the folder already, but
  the user expected a click on the project to. Known cost: the same kind of row does two things, and
  a click meant to fold a closed project opens a window.
- Who: the user asked for it and took Claude's suggestions for the details ("go with your
  suggestions").
- Rejected: every project header opens its window (folding by the name is handy where there are chat
  rows to click); an "open window" button on the header while the mouse is over it (no surprise
  clicks, but one more thing to aim at); dropping the **Closed** row.

## 2026-12-07 — Install and update with one PowerShell line; the Marketplace stays under Later (to-do #44)
- Decision: README.md "Install and run" step 1 is one PowerShell line that asks the GitHub API for
  the latest release, downloads its `.vsix` asset (picked by name) and runs
  `code --install-extension`; running it again updates. The manual way stays as one sentence
  (download from the latest release, Install from VSIX…) with no version number, so a release no
  longer edits README.md. The release notes give the same line. The repo URL in that line is
  allowed: it is a link to the repo (the exception of 2026-11-03, now with "README install
  command"). Measured details: docs/research/distribution.md, "One-line install command".
- Reason: installing meant opening the release page, downloading a file whose name changes each
  version and typing that name; an update repeated all of it. Install Hooks was already one click.
- Who: the user chose the one-line command over the Marketplace and an update check ("go with your
  suggestions"); the details were Claude's suggestions, agreed the same way.
- Rejected: the VS Code Marketplace now (needs a publisher account, an icon and per-platform
  packages; stays under Later); an update check inside the extension (more code for what the line
  already does); a fixed-name second asset for `/releases/latest/download/<file>` (a second upload
  at every release); `assets[0]` (breaks if a release ever carries another file).

## 2026-12-06 — Row menus read no setting: a divider's style is in its contextValue (to-do #43)
- Decision: the `when` clauses of the sidebar rows' menus (`view/item/context`) never use a
  `config.*` key. What a row's menu depends on goes into the row's `contextValue`: a divider row
  is `divider` (one-row style) or `divider.aboveAndBelow`, and the style switch offers the other
  style by matching it. A unit test (`test/unit/manifest.test.ts`) fails on a `config.` key there.
- Reason: VS Code re-renders every row of the tree whenever a context key the row menus use
  changes, and a *default* configuration change (a few at every startup, e.g. the terminal-profile
  detection, and whenever VS Code or an extension adds settings) reports every `config.*` key as
  changed. With `config.sessionInbox.dividerStyle` in two menus (to-do #42) the rows were
  re-rendered at random moments, and `redraw.gui.ts` failed on most runs
  (docs/research/gui-testing.md, "Cause, 2026-12-06 ~21:50"). The `contextValue` changes only
  when the extension redraws, which a style change does anyway.
- Who: Claude suggested, the user agreed ("go with your suggestions").
- Rejected: a context key of the extension's own set by `setContext` (like `sessionInbox.groupBy`):
  works too, but needs a call on every setting change for nothing more. Making the GUI test ignore
  indent-guide changes: it would have hidden a real re-render.

## 2026-12-06 — Dividers with a text between the project headers, kept in `sessionInbox.projectOrder` (to-do #42)
- Decision: grouped by project, a divider is a flat row between project headers, `── Work ──────`
  (the line in the label), starting at the icon column: no icon, or on a coloured row a
  `chrome-minimize` line icon (a coloured row needs an icon), which leaves a small gap; the text
  row of the three-row style has a `blank` icon. Not foldable, counts nothing, opens nothing. It is
  stored in `sessionInbox.projectOrder` among the project names as `{ "divider": "Work" }`, so its
  place is its place in the list, with an optional theme colour id as `"color"` for its text and
  lines (right-click **Set Divider Color…**, the status colour pick; none by default; only the
  divider's rows, never the projects under it). The user setting `sessionInbox.dividerStyle`
  draws it as one row (`inline`, the default) or three: a line row, its text, a line row
  (`aboveAndBelow`); all three act as the divider. A divider's right-click menu switches the
  setting for all dividers (it offers only the style not in use). Right-click a project header: **Add Divider Above…** (saves the
  whole order shown, like a drag); right-click a divider: **Rename Divider…**, **Remove Divider**
  (no confirmation). A divider is dragged like a header and takes the target's place; a project
  dropped on a divider takes its place too (dragged down: first under it; up: last above it). A
  divider shows also with no project under it; with no project at all none shows (the welcome
  text does). New projects come after the last divider. A divider needs text; two may have the
  same text (rows are told apart by their place among the dividers). **Reset Project Order**
  became **Reset Project Order and Dividers** and removes both. Grouped by state and in the tray
  there are no dividers. A right-click command whose divider another window changed meanwhile
  does nothing and says so.
- Reason: the user wants to split the project list into named parts. A flat row keeps the list's
  indent and reuses the drag rule of to-do #40 unchanged; one list in one setting keeps dividers
  and projects in step in every window, and older versions just skip the objects. The first look
  (its text, then a dim line as the description, no icon) looked too much like the rows under it
  (the user, testing); a tree row can't be thicker, bold or taller, so the look uses what can be
  drawn: colour and a full-brightness line on both sides (screenshots,
  docs/research/gui-testing.md). The three-row style is the user's "a line above and below",
  made a setting at the user's request; one row stays the default as three rows per divider take
  room. The user asked for the lines to reach the left edge: the arrow column is kept empty on
  every tree row, so the icon column is as far as a row can draw.
- Decided by: the user ("go with your suggestions"), on Claude's suggestions; the colour and the
  style setting asked for by the user.
- Rejected: a foldable section holding its projects (a third tree level indents every chat row once
  more in a narrow sidebar, and projects outside any section need a place; its gain, folding a
  section away, could be a later to-do); new projects above the first divider (they would shift
  the dragged order, as rejected in to-do #40); a divider as a prefixed string such as
  `"--- Work"` (a folder could be named so); a reset that keeps the dividers (with no order they
  would all pile up at the top); a heavier line `━` (draws the same as `─`); bold text through
  label highlights (draws a search-match box); capitals made by the extension (type them); a
  one-row overline/underline of combining characters (changes the text's characters); a colour
  pick right after typing the text (shown even when no colour is wanted); a style per divider
  (mixed looks in one list, twice the work); a webview sidebar to draw into the arrow column (a
  rewrite of the whole tree).

## 2026-12-06 — Projects can be dragged into your own order, saved in `sessionInbox.projectOrder` (to-do #40)
- Decision: grouped by project, a project header dropped on a project (its header or any row
  under it) takes that project's place: dragged down it lands below it, dragged up above it; on
  the empty space below the list it goes last. The order is the user setting
  `sessionInbox.projectOrder`, a list of names matched ignoring case; listed projects come first
  in its order, the rest after them A-Z. A drag saves every project shown at that moment, and
  listed projects with no chat running keep their place. **Reset Project Order** (the sidebar's
  "…" menu, grouped by project) removes the setting. Grouped by state nothing is reordered (the
  "Closed" group stays A-Z); the tray keeps its own order.
- Reason: the user wants their own order. A project stays put while chats come and go and change
  state, so an order of projects lasts. A user setting reaches every window at once
  (`onDidChangeConfiguration`) and can be edited by hand. VS Code's tree drop gives only the row
  dropped on, no above/below line; with "takes its place" every position can be reached by a drop
  on a row, also when the list fills the view and there's no empty space.
- Decided by: the user ("go with your suggestions"), on Claude's suggestions. "Takes its place"
  replaces the to-do's first idea, "always above", which can't reach the last place in a full view.
- Revises 2026-11-01 "To-do #8 groups by project instead of sorting by name": projects are A-Z
  only until an order is set.
- Rejected: dragging chats (each new chat and state change would land somewhere you didn't
  choose, and it replaces "the one that waited longest comes first"; an order keyed by session id
  would also need a file in the status folder with upkeep); an `order` number in each
  `sessionInbox.projects` entry (every drag rewrites several numbers and adds an entry per
  project; harder to read and edit); new projects first (they would shift the dragged order);
  the tray following the order (it would need the list in `.tray-looks`).

## 2026-12-06 — Six preset project statuses, each saved with its own colour (to-do #41)
- Decision: **Set Project Status…** offers On hold (orange), Come back later (blue), Waiting on
  someone (yellow), Blocked (red), Someday (purple) and Finished (green) (`statusChoices`), each
  with its colour's name as the description. Picking a preset saves its colour as `statusColor` in
  the same write, replacing the colour the project had; it is then an ordinary saved colour, so
  **Set Status Color…** changes it and "No color" removes it. Picking the current status again
  and **Type your own…** keep the colour the project has (also when the typed text is a preset's
  name); a current preset with no colour (set before presets had colours) gets its colour when
  picked again ("current · orange"; found in the review). Every status still parks the project. The colour ids are from `statusColorChoices`.
- Reason: the user wants more statuses offered, each in a colour of its own, without the second
  step. Saving the colour keeps the tray, the file decoration and the colour pick unchanged.
- Decided by: the user ("go with your suggestions"), on Claude's suggestions for the list, the
  colours and the rest below.
- Revises 2026-11-11: "colours fixed per preset" and "a fixed list of statuses" were rejected
  there. Both stay open here: any text can still be typed, and the colour can still be picked per
  project.
- Rejected: working the colour out from the status text when drawing (no colour saved): "No
  color" on a preset would then need a saved "none"; statuses that only label and don't park (a
  second kind of status, and typed text can't say which kind); your own presets as a setting (not
  now; Later if wanted); "Done" as a preset (clashes with the sidebar's **Done** group); keeping
  the project's colour when a preset is picked (the preset is what you just chose).

## 2026-12-06 — The sidebar redraws only when a row changes; working rows A-Z; a lost menu click says so (to-do #39)
- Decision: the sidebar fires its redraw only when what a row shows, or the data its commands get,
  differs from the last redraw (`Sidebar.redraw`, comparing every row as JSON). A working chat's
  `timestamp` and `tool_name` are left out of that (`drawnStatus`): they change with every tool
  call, no command reads them, and the hover shows the time to the minute, which is compared.
  Working chats are listed A-Z by project, then by session id, instead of by last activity. A
  right-click command that gets no row shows "the list changed just as you clicked, so nothing was
  done. Try again." (`onRow` in extension.ts). The GUI test keeps its quiet-tree wait before
  right-clicks.
- Reason: a full redraw makes VS Code's extension host forget every row until the window fetches
  them again, and a menu click in that gap reaches the command with no row (checked in VS Code
  1.144's code; docs/research/gui-testing.md). Every hook write and every 30 s tick redrew, though
  most change nothing shown. Measured with the fix: 0 of 49 clicks lost during writes that change
  nothing shown; 4 of 49 lost during writes that do, all 4 with the message. The order by last
  activity swapped two working chats on nearly every tool call, which redrew anyway (found in the
  review).
- Decided by: the user ("go with your suggestions"), on Claude's suggestions; the A-Z order of
  working rows was added after the review, and is in the hand-over for the user to veto.
- Rejected: using the selected or focused row when none is given (both are looked up in the same
  cleared list, and the focused-row API is proposed only); refreshing only the changed rows (a
  group's refresh still clears its rows, and it needs node objects kept across reads, a bigger
  change); a retry in the command (it never sees which row was clicked); dropping the time from a
  working chat's hover (a visible loss for a once-a-minute redraw).

## 2026-12-04 — A flaky GUI test is fixed by its cause, never retried; a failure saves evidence (to-do #38)
- Decision: `sidebar.gui.ts` waits before every right-click until the sidebar tree has had no DOM
  change for 400 ms (at most 5 s). Each of its tests starts clean (`beforeEach`: Escape any open
  menu or quick input, group by state), so one failure can't fail the tests after it. A failed test
  saves a PNG and prints a timeline (`test/gui/evidence.ts`, `$env:TEMP\session-inbox-gui-failures\`).
  The extension itself is unchanged: a menu click during a redraw doing nothing is Someday to-do #39.
- Reason: the lost Mark for Later was a tree redraw landing 10–14 ms after the menu click, which
  gives the command no row (2 of 51 tries in a sweep, measured; docs/research/gui-testing.md). With
  the wait: 13 of 13 runs passed (measured), against about 1 failing run in 3–8 before.
- Decided by: the user ("go with your suggestions"), on Claude's suggestions; "no retries" was in
  the to-do as the user asked for it.
- Rejected: automatic retries (they would hide the same lost click if a user hit it); fixing the
  extension in this to-do (a product change that needs its own choice of approach: to-do #39); a
  fixed sleep before each right-click (too long or too short; the quiet wait ends as soon as the
  tree is still, 400–654 ms measured).

## 2026-12-03 — A GUI-test VS Code that won't close is killed after 15 s; the run still passes (to-do #34)
- Decision: `launch.ts` gives each test VS Code 15 s to close (`closeWithin`). After that it kills
  the process tree (`taskkill /T /F`), prints one `WARNING:` line with the open window titles, and
  the tests still pass. A temp folder that can't be removed after a kill also only warns.
  `test:gui` runs with `--test-force-exit`, so a file whose tests and hooks are done always ends.
- Reason: a run hung ~8.7 h on 2026-12-02 after its tests had passed; the cause is unknown
  (docs/research/gui-testing.md). The tests themselves passed, so failing the run would point at
  the wrong thing; the warning is enough to note it. Normal closes took 0.35–0.75 s in the suite
  (measured), so 15 s is far from a slow but normal close.
- Decided by: the user, on Claude's suggestions.
- Rejected: failing the run after a kill (an infrastructure hiccup would look like a broken step);
  a close limit without `--test-force-exit` (a handle left open after the `after` hook, the other
  possible cause, would still hang the run). Accepted cost: the flag also hides a handle a test file
  leaks, which used to show as a hang.

## 2026-12-03 — Mark as Your Turn writes the open chat's status file itself (to-do #36)
- Decision: right-click **Mark as Your Turn** on an Open row (not one of a parked project) creates
  the chat's own `<session_id>.json` the way the hook would: `done`, message "Marked as your turn",
  the click time, folder and worktree as the hook works them out, plus `marked: true`. Created only
  when the chat has no file (a temp file hard-linked to the name, which fails if one is there), so it
  never replaces a hook's write; if there is one, the click says so and changes nothing. From then on
  the existing rules apply: counted everywhere (the tray unchanged), replaced by the chat's next hook
  write, kept by `SessionEnd` across a restart (it keeps every field, `marked` too), and it can be
  marked for later; a Later mark on the open chat ends by itself (the new file is newer).
  **Remove Your Turn** (rows whose file has `marked`) deletes the file only while it still has
  `marked` and is `done`, so never a file the hook wrote (the hook's own writes have no `marked`).
- Reason: the status file is the one source every reader (each window, the tray) already counts
  from, so a file that looks like a hook's `done` needs no new rule and no tray change: one step,
  ~200 lines, instead of the to-do's two steps and 300+ lines.
- Changes to-do #10's "leftovers are never deleted" only for Remove Your Turn on a file the
  extension wrote itself; the extension still deletes nothing else.
- Accepted limit: a hook write landing between Remove's read and its delete (~1 ms, while you click
  the row) is lost; the chat then shows as Open until its next hook write.
- Decided by: the user ("go with your suggestions"), on Claude's suggestions.
- Rejected: the to-do's plan, a mark by session id in `.later` or its own file (the extension and
  the tray would each need a copy of the new rule, and the tray would have to list Open chats); no
  Remove command, undoing a misclick with Mark for Later (the row would land in Later, not Open);
  `writeFile` with the `wx` flag instead of the hard link (a reader could see half a file).

## 2026-12-03 — To-do #35's code review: four findings fixed in to-do #37, five left
- Decision: fix in to-do #37 (before release 0.3.0): (1) a kept file counts only once a process
  with its session id started after `ended`; (4) `SessionEnd` keeps the file only for VS Code chats
  (`CLAUDE_CODE_ENTRYPOINT` is `claude-vscode`, if hooks get it; checked first); (6) a `working`
  file turned `done` gets the end time as `timestamp`; (8) a stale comment in `later.ts`.
- Reason: (1) closes three findings with one rule: a closing tab counted while its process exits,
  a chat open in two tabs counted as Done when one closes, and a same-process `/resume`; (4) every
  `claude -p`, CLI or desktop-app run would leave a file read on every refresh (tray read loop: ~5
  ms at 24 files, 26-42 ms at 150, measured); (6) the row's time means "your turn since"
  everywhere; (8) comment only.
- Decided by: the user ("go with your suggestion" on each finding, one at a time).
- Built (to-do #37, user "go with your suggestions", 2026-12-03): hooks do get
  `CLAUDE_CODE_ENTRYPOINT` (measured: `sdk-cli` for `claude -p`, docs/research/hooks.md). (4) deletes
  only when it is set and isn't `claude-vscode`; with none the file is kept, so a Claude Code that
  stopped setting it keeps working as now (rejected: keep only on `claude-vscode`, which would then
  silently lose every restored chat). Terminal CLI chats lose their kept file (the inbox covers VS
  Code chats only). A `claude -p` that a VS Code chat runs inherits `claude-vscode` and is kept
  (rare, cleaned after 7 days). (1) counts a kept file when every running process of the chat
  started after `ended` (the earliest start, as the background-task rule and the tray already use),
  not any one: they differ only while an old process overlaps a new one. From #37's code review
  (Claude): a running chat whose kept file is hidden shows as "Open" instead of missing, so the
  two-tab case and a restored process that started before the hook wrote `ended` (not seen) fall
  back to the pre-#35 look; no time margin added.
- Rejected (left as they are): (2) the hook leaving the file alone while a second process of the
  chat runs: rare, and after (1) the result is a briefly hidden row, not a wrong count; known limit
  in docs/research/hooks.md. (3) deleting the file on `reason` "resume": nobody has seen the VS Code
  extension send it, and (1) covers the case either way. (5) cleaning `.tmp` leftovers: 0 seen in
  a month of use. (7) remembering the last good `~/.claude/sessions` reading: already an accepted
  limit of #35, 0 unreadable reads in 2,897 rounds (90 s, measured), and a stale reading has its
  own error. (9) retrying the delete after `/clear`: older than #35, and a failure leaves one hidden
  leftover, the accepted outcome for any chat that ends without `SessionEnd`.

## 2026-12-02 — `SessionEnd` keeps the status file, so a chat that was your turn is again after a restart (to-do #35)
- Decision: on `SessionEnd` the status hook keeps the chat's status file instead of deleting it: a
  `done` gets `ended` (the time) and keeps its `timestamp`; a `working` or `waiting` one becomes
  `done`, "Interrupted while working" / "Interrupted: <message>". Still deleted: a broken file, and
  any file after `/clear` (`reason` "clear"); one that can't be read just then is left as it is. The
  next hook write replaces the file without `ended`. A kept file counts only while a
  running chat has its session id; when that can't be told (no usable `~/.claude/sessions`), files
  with `ended` are hidden (`onlyLive`, the tray's `Is-Ended`). Each `SessionEnd` deletes files with
  `ended` last written over 7 days ago whose session id no `~/.claude/sessions/*.json` names, and
  nothing when that folder is missing or empty or any file in it can't be read. The manual override is split: a restored
  Done that isn't your turn is Mark for Later (to-do #33, unchanged); marking an Open chat as your
  turn is to-do #36 (Someday).
- Reason: a VS Code restart ended every chat and the hook deleted their files, so every chat came
  back "Open" and the user had to remember which ones needed them. A status file is matched to a
  running chat by session id only, and a restored chat keeps its id (measured, to-do #33), so keeping
  the file brings the state back with no change to the counting. The hook can't tell a closed tab
  from a restart, but a closed chat's file is hidden anyway (no process). The clean-up because every
  closed chat now leaves a file (~18 chats a day, measured from transcripts), and the hidden-when-
  unknown rule because to-do #10's safe fallback (show every file) would otherwise count a week of
  closed chats.
- Changes to-do #10's "leftovers are hidden, never deleted": that still holds for files the hook
  didn't keep (a chat that ended without `SessionEnd`).
- Accepted limits: a tab not shown for 7 days after a restart, or a chat closed before the new hook
  was installed, is "Open"; a closed chat reopened from Claude's history within 7 days shows as it
  was (a done one counts); while `~/.claude/sessions` can't be read for a moment, restored chats drop
  out of the count for that moment. Not measured: whether a crash fires `SessionEnd` (if not, the file
  keeps its last state, so a working chat stays "Working").
- Decided by: the user ("automatic but you can manually override"), on Claude's suggestions.
- Rejected: a right-click **Mark as Your Turn** on Open rows as the main way (you'd have to remember
  which chats needed you; ~300 lines, and the tray lists no Open chats): kept as to-do #36 for the
  cases the automatic way misses. Clean-up by the extension (it would break to-do #10's rule for
  every leftover, not only kept files). Keeping kept files with no clean-up (~530 a month, read on
  every refresh).

## 2026-12-02 — A done or open chat can be marked for later, until it writes something newer (to-do #33)
- Decision: right-click **Mark for Later** on a row shown as `done` or `open` writes
  `~/.claude/session-status/.later` (`{ "<session_id>": "<ISO time>" }`, no `.json` so no reader
  takes it for a status): a done chat's own reply time (a reply that came in after the row was
  drawn is newer, so it still counts), an open chat's click time. The chat is `later` while its
  status file is no newer than the mark (compared in whole ms), or it has none (`open`): not counted
  (badge, status bar, tray), listed with a grey clock and "later", in its own "Later" group after
  Working (out of "Open"); the project header's colour skips it. A newer hook write ends the mark,
  and the first window that reads it removes the mark from the file (`pruneLater`, one write), so a
  restart can't bring it back. Each write also drops marks whose status file is gone for 30 days
  after the mark (one that can't be read just then keeps its mark), and never overwrites a `.later`
  it couldn't read; a `.later` that can't be read just now keeps the last marks (extension and
  tray). **Remove from Later** removes one. A parked project's done stays "Parked" and gets no menu
  item. The tray copies the rule for `done` (`Is-Later`; it lists no open chats), kept equal by
  `tray.test.ts`. Waiting and working chats can't be marked.
- Reason: a chat that handed its work to a worktree window stayed green and counted for 40+ min
  (2026-12-02), although the user meant to come back only after the worktree finished. And after a
  VS Code restart every chat is "Open" (the quit deleted its status file), so a tab kept open on
  purpose ("come back later", "test later") looked like all the others. A chat keeps its session id
  across a restart (measured, docs/research/hooks.md), so a mark by id outlasts it; a file in the
  watched status folder reaches every window and the tray at once.
- First built the same day as **Mark as Seen**: done rows only, the mark was the status's exact
  timestamp. Changed (user, after testing) because the restart deleted the status file and so ended
  every mark, and Open rows couldn't be marked. Renamed "Later" in the user's words; the code and
  file are named the same (`later.ts`, `.later`).
- Not dropped for a chat that isn't running: after a restart only each window's visible tab starts,
  the others when shown, so "not running" can't tell a closed chat from a dormant tab.
- Accepted limits: two windows changing marks in the same instant can lose one (one user clicks
  in one window at a time); keys that differ only by case make the tray read no marks (Windows
  PowerShell 5.1's `ConvertFrom-Json`), which Claude's lowercase UUID session ids never produce.
- Decided by: the user, on Claude's suggestions (to-do #33).
- Rejected: a `later` field in the status file (the hook rewrites the whole file, so the extension
  writing it would race the hook); `globalState` (other windows see it only after a reload); the
  `sessionInbox.projects` setting (per-chat marks that change hourly don't belong in settings.json);
  a time limit (the chat stays listed, so it isn't lost); marking from the tray menu (it lists only
  chats that need you); a reason text per mark (the row already shows the chat's last message;
  could be a Someday to-do).

## 2026-12-02 — A leftover `<pid>.json` whose PID was reused is told apart by `procStart` (to-do #32)
- Decision: a `~/.claude/sessions/<pid>.json` counts only if the process with that PID started
  within 1 s of the file's `procStart` (a Windows FILETIME string). The extension gets start times
  from one `powershell.exe` call (5 s timeout) for PIDs not seen with that `procStart` before,
  keeps every answer per PID + `procStart` (failures too, so nothing is retried on every refresh),
  drops all answers every 10 min (a failed lookup is retried, and a chat killed and its PID taken
  between two refreshes is still caught), and waits for the lookup (~0.2 s, once per new chat).
  The tray reads `StartTime` of the processes it already lists, on every read.
  Counted as before (PID only): `procStart` missing or not digits between 2000 and tomorrow, start
  time unreadable, lookup failed, not Windows. Leftovers are hidden, not deleted. The "Open" rows
  are also made one per chat id.
- Reason: Windows reuses PIDs; measured 2026-12-02, a dead slide-out chat's file counted as running
  because Discord had its PID. A process's start time never changes, so one lookup per file is
  enough, and it comes from Windows itself. The 1 s margin and the range check keep a change in
  Claude's format from hiding every live chat. Research: docs/research/hooks.md.
- Decided by: the user, on Claude's suggestions (to-do #32).
- Rejected: Claude's named pipe (`messagingSocketPath`, ~2 ms, no process): a second undocumented
  field, and a chat without the pipe would be hidden. Deleting leftover files: the 2026-11-01
  decision keeps hiding only. A lookup on every refresh: it runs on every tool call of every chat.
  Answers kept forever (the first plan; the code review found a failed lookup and a quickly reused
  PID would then stay wrong until VS Code restarts).
  Showing a new chat at once and correcting it after the lookup: a leftover would flash in for
  ~0.2 s.

## 2026-11-15 — Quick tray toggles: the extension orders start and stop, and stops twice (to-do #31)
- Decision: each window's extension (`trayFollower`, `extension/src/tray.ts`):
  - starts the tray only once every `-Stop` it sent has exited, and skips the start if the
    setting is off again by then;
  - when the setting is turned off, sends `-Stop` and, if the setting is still off, a second
    `-Stop` 15 s later.
  The tray script and the one-copy rule are unchanged.
- Reason: off and straight on could leave no tray, and off, on, off within ~2 s could leave a tray
  running (both measured, docs/research/tray.md "Quick toggles"). Only the extension knows the
  order of the toggles: the script's stop event can't tell which copy a `-Stop` was meant for.
- Decided by: the user, on Claude's suggestions.
- Rejected:
  - A "wanted on/off" file that the tray reads every tick. It needs no timing, but it is about 3
    times the code, a new file in the status folder, and a change to how stopping works.
  - Having the starting copy report back over stdout. It risks a broken pipe once the window
    that read it closes, because the tray outlives the window.
  - A `-Stop` that keeps trying until the mutex is free. A start that is still waiting can take
    over after it.

## 2026-11-15 — Releases through a global `/release` skill, suggested by finish-step
- Decision: a new version is made with the global `/release` skill (`~/.claude/skills/release/`,
  used by every project that releases): it turns Unreleased into a version, changes the version
  number everywhere it appears, builds and checks the release files, and gives the user the push,
  tag and `gh release create` commands. Each project keeps its own release steps in one file,
  named by a `Release steps:` line in its CLAUDE.md. finish-step (here and in the new-project
  template) will suggest `/release` when a finished to-do leaves user-visible lines under
  Unreleased in a project that has a release. The skill runs only when the user types it.
  Next version of this project: 0.2.0.
- Reason: README.md on `main` described features (project status, parked projects) that the
  released 0.1.0 `.vsix` doesn't have: 16 commits and 4 user-visible changes since `v0.1.0`
  (measured), and no step that asked "release now?". The steps were written down
  (docs/research/distribution.md); nothing triggered them. Several of the user's projects
  release, each with its steps in a different place.
- Decided by: the user, on Claude's suggestions.
- Rejected: release-please / semantic-release / a GitHub Actions workflow (for now; it writes the
  changelog from commit messages instead of lines written for users, needs CI that no project has,
  some builds need this PC's tools, and semantic-release publishes on every push; worth it once a
  project releases monthly or more, gets outside pull requests, or publishes to a store through CI,
  e.g. the Marketplace under Later); marking unreleased features in the README, or editing the
  README only at release time (work at every step, stale again); a hook (can't judge whether a
  change is worth a release); a reminder after every step (noise).

## 2026-11-14 — A short README; each feature in detail in docs/guide.md (to-do #29)
- Decision: README.md's Features becomes one bullet per feature (one or two lines, no edge cases
  or numbers that change often; a default such as 10 minutes is fine), its bold name linking to that feature's section in the new docs/guide.md ("Session
  Inbox user guide"). The guide holds the old Features subsections word for word (as `##`
  headings, so the anchors keep their names), "What Install Hooks does" (README keeps a 3-line
  summary) and "Your own popup hook" (the reminder's stdin JSON and the `.reveal` file; README's
  "Optional: desktop popups" keeps its heading and 3 lines that link there). The Settings table
  stays whole and links into the guide; Install and run keeps its steps and the by-hand
  `<details>` block; How it works, Requirements, Development, Credits and License are unchanged.
  `extension/README.md` links to the guide too, by absolute GitHub URL. No CHANGELOG line (only a
  link changes in the `.vsix`). The guide doesn't explain How it works in more depth
  (docs/research/hooks.md has that). Revises 2026-11-04 (the order stays; Features is shortened).
- Reason: README.md was 286 lines, 123 of them Features, written like a manual with edge cases
  ("45 minutes after the reply", `explorer.decorations.colors`); a visitor scrolled to line 153
  to reach Install and run. After: 164 lines, Install and run at line 48 (both measured).
- Decided by: the user, on Claude's suggestions.
- Rejected: a root `GUIDE.md` (one more file at the top level); moving Development to
  CONTRIBUTING.md (suggests outside contributions are wanted; it's 21 lines at the bottom, in no
  one's way); a `<details>` block per feature (hides text, anchors into collapsed blocks are
  awkward, the file stays as long); only moving Install and run above Features (cheapest, but
  Features stays 123 lines); a hand-made contents list in the guide (the README's Features list
  already is one, and it would be one more thing to keep in step).

## 2026-11-14 — A project with a status is parked: its done chats aren't counted (to-do #28 B)
- Decision: a project with a hand-set status (any text) is parked. Its `done` chats don't count
  in the badge, the status bar or the tray (`countStates` counts them as `parked`). Its `waiting`
  chats still count, and reminders (which are only for `waiting`) are unchanged. Grouped by state,
  its done chats get a **Parked (N)** group after Open, before Closed, so the Waiting and Done
  headers add up to the badge; grouped by project nothing moves (the header names the status). The
  status bar hover adds "Parked (done, not counted): N". The tray reads the parked projects from
  `.tray-looks` (`parked`, lowercase labels); a file without it parks nothing. A status set or
  cleared re-counts at once from the last read (no new read, so the tree isn't drawn twice).
- Reason: a paused project's finished chat kept counting as "your turn". A permission prompt
  means something you started is stuck, so it still counts.
- Decided by: the user ("Go with your suggestions", 2026-11-11 for the count, 2026-11-14 for the
  group, the hover line and the tray).
- Rejected: nothing of a parked project counts (a stuck prompt would go unseen); the status only
  a label; leaving a parked done in the Done group (its header would disagree with the badge);
  re-reading the folder on a setting change (a second tree redraw right after the first cancelled
  a hover in the GUI test, docs/research/gui-testing.md).

## 2026-11-11 — A project status set by hand, in its own colour, listed as "Closed" when no chat runs (to-do #28 A)
- Decision: **Set Project Status…** (right-click a project header; grouped by state, a session row
  or a closed row) or the palette's **Set Status of This Project…** (the window's folder; several:
  VS Code's folder pick) sets free text: "On hold", "Come back later", or "Type your own…" (an
  input box). Stored in the user setting `sessionInbox.projects` → `status`, with `folder` from
  the session's start folder (`sessionFolder`) or the window's folder; an unknown folder keeps the
  one saved before. The status follows the project's name in the label (`PeacefreeWeb · On hold`).
  **Set Status Color…** picks one of 9 theme colours by name (`statusColor`, a theme colour id;
  any other id by hand) for the label: a `FileDecorationProvider` colours rows given a made-up
  `session-inbox-project:/<name>` URI, the only way to colour a tree row's text. The icon keeps the
  state colour. A project with a status and no running chat stays in the Sessions tree: grouped by
  project its header (with its focus row) and a grey **Closed** row; grouped by state a **Closed**
  group at the end; a click opens the saved folder (`vscode.openFolder`, no tab reveal); never
  counted. **Clear Project Status** removes status, folder and colour. Only cleared by hand. Every
  status means the same: parked (what that does to the count is step B).
- Reason: the user wants to park projects and still see them when their windows are closed, and
  to tell them apart by a colour of their own, in the Sessions tree they already look at. A user
  setting like the icon: every window redraws at once, it outlives the windows, it can be edited by
  hand.
- Decided by: the user. First round ("Go with your suggestions"): free text, a separate view.
  After testing it the user asked for a colour of their own, then for the colour on the Sessions
  text and no separate view ("I don't think having a projects tab is giving me much value"), and
  took Claude's suggestions for how (status in the label, closed projects as "Closed" rows).
- Rejected: a separate "Projects" view (built first, then dropped by the user: little value, and
  with two views VS Code hides the "Group by" button until the mouse is over the view); the status
  in the grey description (VS Code can't colour it); only the status text in colour (VS Code gives a
  row's label one colour; a status row of its own under the header was offered, the user kept the
  coloured name and status); a colour on the icon (it stays the state's,
  2026-11-02); hex codes (VS Code colours only by theme colour id); coloured dots in the colour pick
  (the pick draws them grey, measured in 1.144); colours fixed per preset (the user wants to pick;
  revised 2026-12-06, to-do #41: a preset saves a colour you can still change);
  one colour per status text for all projects (statuses are free text, often with a note); a fixed
  list of statuses (still so: six presets since 2026-12-06, any text can be typed); clearing by itself when you work in the project again; a folder picker for a
  project never opened (open its window, use the palette); one pick that also takes typed text (VS
  Code sorts the typed entry above a preset it partly matches, and `QuickPick.sortByLabel` is
  proposed API, so "on h" + Enter would save "on h").
- Found while building: on a row with a URI, VS Code draws the file icon theme's folder in place of
  the `folder` (and `file`) codicon, without the state colour; such rows use `symbol-folder` /
  `symbol-file`, the same glyphs (seen in a probe screenshot, VS Code 1.144). With a URI and no
  tooltip the hover would show the made-up URI, so project headers get one (folder and status).

## 2026-11-05 — A `done` whose reply left a background task running counts as `working` (to-do #27)
- Decision: on `Stop` the hook counts the background tasks (commands, agents, monitors) that the
  chat's transcript shows started and not ended (ended: a `<task-notification>` or a `TaskStop` on
  that task id), and writes it as `background`; `state` stays `done`. The extension and the tray show a `done` with `background` > 0 as `working` (row text
  "background task · <the reply's line>"), not counted, until the file changes (Claude's next reply
  ends with its own `Stop`), the chat's process started after the reply (restarted: the task died,
  and no hook fires for that), or 45 minutes after the reply. With no timestamp it stays `done`.
  The `notify.ps1` popup still fires at that `Stop`.
- Reason: 11% of replies (measured over 7 days) ended with a task running, and Claude reports on
  it by itself, so "your turn" was wrong for them. Keeping `state: "done"` in the file means an
  older extension or tray counts it as before, and the fallback needs no hook. 45 min covers every
  measured wait (longest 38.4 min). docs/research/hooks.md, `Stop`.
- Decided by: the user ("go with your suggestions", to-do #27).
- Rejected: Claude's own `status` in `~/.claude/sessions/<pid>.json` as the signal (it turns
  `idle` at `Stop` with a task running, measured); a fourth state or group "Background" (more UI
  and colours for a short wait); `run_in_background` alone (misses agents, which run in the
  background without it); 45 min as a setting (a fixed number until someone needs another);
  skipping the popup (it's the user's own hook); counting only tasks started since the user's last
  prompt, against dev servers (simulated over 1,087 replies: the same 3 wrong, 5 right ones lost);
  scanning only the transcript's new part since the last `Stop` (a Stop costs at most 0.15 s more
  than a PostToolUse today, measured).

## 2026-11-04 — README order: Features, How it works, Install and run, Settings, popups, Development (to-do #26)
(Revised 2026-11-14, to-do #29: the order stays, but Features is one line per feature and the
details are in docs/guide.md; see "A short README" above.)
- Decision: README.md goes pitch, pictures, **Features** (`###` subsections: status bar, sidebar,
  where a project stands, clicking a session, reminders, tray icon), **How it works** (the old
  "It has two parts" list without its feature bullets), Requirements (user only), **Install and
  run** (user only; the by-hand hook steps in a collapsed `<details>` block), **Settings** (a table
  of every setting with its default), Optional: desktop popups, **Development** (build from source,
  F5, checks, GUI test, screenshots, Node version), Changelog, Credits, License. The headings
  "Install and run" and "Optional: desktop popups" keep their names: the `extension/README.md`
  inside the released 0.1.0 `.vsix` links to `#install-and-run` and `#optional-desktop-popups`.
  The `.vsix` file name in the install example is updated at each release (a release step in
  docs/research/distribution.md). No CHANGELOG line: the extension doesn't change, and README.md
  isn't in the `.vsix`.
- Reason: the old "Status" section was one 55-line block that read like a build log, and
  "Install and run" mixed what a user needs with contributor steps, so a visitor couldn't find
  what it does, how to install it and which settings exist at a glance. Every user-relevant fact
  was kept (checked one by one against the old text).
- Decided by: the user, on Claude's suggestions.
- Rejected: a commands table (only Install Hooks is in the Command Palette; the other commands are
  a title-bar button, a click or a right-click, named where they're used); renaming "Install and
  run" to "Install" with a hand-made `<a id>` anchor (works on GitHub only through its
  `user-content-` id rewriting, so less safe than keeping the heading); a version-free install
  example (`code --install-extension` needs the real file name).

## 2026-11-03 — A `.vsix` on a GitHub release; the repo URL is allowed in tracked files (to-do #25)
- Decision: releases are a `.vsix` attached to a GitHub release, tagged `v<version>` (`v0.1.0`
  first). `extension/package.json` gets `repository` (the GitHub URL, `directory: extension`) and
  `npm run package` drops `--allow-missing-repository`. That URL, which holds the GitHub login, is
  allowed in tracked files where a link to the repo is needed: `repository`, README.md's release
  link, CHANGELOG.md's link references and `extension/README.md`. `extension/README.md` shows the
  two `docs/images/` pictures by absolute `…/raw/HEAD/…` URLs and links to the main README; LICENSE
  stays a relative link (vsce rewrites it to the root LICENSE, measured). CHANGELOG.md gets
  `[Unreleased]` (compare `v0.1.0...HEAD`) and `[0.1.0]` (`releases/tag/v0.1.0`). The Marketplace
  (publisher, PNG icon, Windows-only targets) and Open VSX moved to "Later". No line under
  Unreleased for the extension page's pictures and links: 0.1.0 isn't released yet, so the first
  GitHub release is v0.1.0 and they ship in it (Claude's choice; the user can change it).
- Reason: a GitHub release needs no new account, token or icon, and makes nothing new public. The
  Marketplace's gains (search, automatic updates) can come later; Azure DevOps global tokens retire
  on 2026-12-01, so publishing there would mean a hand upload or a GitHub Actions setup
  (docs/research/distribution.md). The login in the URL shows people nothing new: they get the
  `.vsix` from that repo page, and the public commits are linked to the account anyway (measured).
- Decided by: the user, on Claude's suggestions.
- Rejected: the Marketplace now; moving the repo to a GitHub organization (takes the login out of
  URLs but not off the repo page, where the latest commit shows the linked account); relative
  picture paths in `extension/README.md` (vsce ignores `repository.directory` and resolves them
  from the repo root, so `../docs/images/…` breaks in the `.vsix` and `docs/images/…` breaks on
  GitHub's view of the file); picture links tied to the tag with `--githubBranch` (needs the
  version in the npm script; `HEAD` shows the current look, fine for screenshots); Open VSX now.

## 2026-11-03 — CHANGELOG.md at the root, first version 0.1.0, copied into the `.vsix` by `npm run package` (to-do #24)
- Decision: one CHANGELOG.md for the whole repo (extension, hook, tray) at the root, in the Keep a
  Changelog 1.1.0 shape: an empty `## [Unreleased]`, then `## [0.1.0] - 2026-11-03` with one
  `### Added` list of what the user sees (no to-do numbers). `extension/package.json` goes from
  `0.0.1` to `0.1.0` to match. The `vscode:prepublish` script (run by `npm run package`) copies
  it to `extension/CHANGELOG.md` (gitignored; `.vscodeignore` has `!CHANGELOG.md`), so the `.vsix`
  has VS Code's "Changelog" tab (measured: vsce packs it as `extension/changelog.md` and lists it
  in the manifest as `Microsoft.VisualStudio.Services.Content.Changelog`). No link references at
  the bottom yet.
- Reason: `0.0.1` reads as a placeholder, and the user asked for the first version now rather than
  everything under Unreleased until a release. finish-step adds lines to the root file only, so a
  copy made by the build can't fall behind. Link references need the repo URL, which holds the
  GitHub login and is undecided (same as the `repository` field).
- Decided by: the user, on Claude's suggestions.
- Rejected: everything under Unreleased until the public release (Keep a Changelog dates a version
  by its release, but the user wanted a first version now); a hand-kept copy in `extension/` like
  `extension/LICENSE` (falls behind at every step); a changelog for the extension only (the hook
  and tray ship inside the `.vsix`); the copy in the `bundle` script next to the `.ps1` files
  (rewrites the file on every compile, GUI test and screenshot run, though only packaging needs
  it; found by the code review).

## 2026-11-03 — README pictures come from `npm run screenshots` (to-do #23)
- Decision: README.md shows two pictures, `docs/images/statusbar.png` and
  `docs/images/sidebar.png`, one above the other after the feature list, copied unedited from
  `npm run screenshots -- statusbar sidebar` (dark theme, sample sessions `demo-a/b/c`). A change
  to a picture is made in `extension/test/gui/screenshots.ts`, never in the PNG, so a re-take gives
  the same picture (measured: two takes in a row are byte-identical with VS Code 1.144, the version
  pinned in `test/gui/launch.ts`; a version bump may change them). The sidebar shot drags the
  sidebar 150 px wider so the waiting message isn't cut off. `extension/README.md` (the Marketplace
  page) has no pictures for now.
- Reason: the shots already come from a real VS Code with sample data, so nothing private shows;
  `docs/` keeps them out of the `.vsix`. `vsce package` stops on a relative image link when there
  is no `repository` field (read in `@vscode/vsce/out/package.js`), and that field is left out on
  purpose (see to-do #25, "Decide how to distribute").
- Decided by: the user, on Claude's suggestions.
- Rejected: one combined picture (the status bar and the sidebar are far apart in the window, so
  one shot is mostly empty); side by side (too wide for GitHub's column, it wraps); a light theme;
  pictures of the tray icon or a popup (both optional, the pictures show what every user gets);
  the default sidebar width (cuts the message to "Needs permis…").

## 2026-11-03 — Popups stay the user's own hook; the README says so (to-do #22)
- Decision: Session Inbox ships no desktop-popup hook. The README says reminders and popup clicks
  need your own `~/.claude/hooks/notify.ps1` and gives what it receives (reminder payload) and what
  a click writes (`.reveal`). The first reminder that can't be sent shows one warning per window,
  with **Turn Off Reminders** (sets `sessionInbox.renotifyMinutes` to 0).
- Reason: the author's `notify.ps1` is mostly focus-fallback code tuned to one machine; a shipped
  hook would be its own medium to-do (design, installer, tests, never overwrite an existing one),
  and the status bar, sidebar and tray already do the inbox's job without popups.
- Decided by: the user, on Claude's suggestions.
- Rejected: shipping a minimal popup hook now (option B; can be a later to-do); a warning at
  startup (would nag every window, also for people who never let a chat wait); a VS Code
  notification as fallback reminder (the reminding window is by design not in front, so it would
  go unseen); a "Learn More" button (the extension has no repository URL to link yet).

## 2026-11-03 — Private-info check: nothing to fix, no fresh repo (to-do #20)
- Decision: the repo stays as it is. No edits to current files, no history rewrite or fresh repo,
  the commit identity (name and email) stays, and the names of the user's other projects stay in
  docs and tests. Findings: docs/research/private-info-check.md.
- Reason: current files hold none of the "Never in tracked files" items. History holds only the
  login (once, in the first LICENSE, removed since) and the commit identity on every commit, which
  the global rule allows; the repo was already public with most commits pushed, so a rewrite
  couldn't take anything back. The other project names link the pseudonym to this repo; the user
  is fine with that ("these are under the pseudonym but I'm fine with that").
- Decided by: the user, on Claude's suggestions.
- Rejected: a fresh one-commit repo (nothing in history calls for it, and pushed commits are
  already public); a GitHub `noreply` commit email (the address is already on the public commits;
  the user can still switch it in git config later); generic names for the other projects (the
  user accepts the link).

## 2026-11-03 — Every project's focus file is `docs/todo.md` by default; `focus` only overrides (to-do #19)
- Decision: with no setting, grouped by project, a project gets its Now row from
  `<project folder>/docs/todo.md`. `sessionInbox.projects` → `focus` is only for a project that
  differs: another path (string), or `false` for no row. The default path is fixed, not a setting
  of its own. Only a path set by hand logs a problem in the output channel; a default file that's
  missing or has no `## Where we are` section is a project without the block yet, so it's silent.
- Reason: the user's skills (new-project, finish-step, build-todo, add-todo) put the block in
  `docs/todo.md` in every project, so opting in per project was busywork (user: "I shouldn't need
  to add the focus entry manually into the json").
- Decided by: the user, on Claude's suggestions.
- Rejected: a right-click "Set Focus File…" on the project header (the user's first idea: still
  six clicks now plus one per new project, for a value that's the same everywhere); a setting for
  the default path (the per-project string covers the odd one out); logging default files too
  (one warning per project that hasn't got the block).

## 2026-11-03 — A project's focus file is re-read on every sidebar update, not watched (to-do #18)
- Decision: the sidebar's "Now" row (grouped by project) comes from the file named by
  `sessionInbox.projects` → `focus`, read again (async, only for projects shown that have `focus`)
  on every sidebar update: each hook event from any chat, and the 30 s re-read. (Since to-do #19
  every project shown has a focus file, `docs/todo.md` unless `focus` says otherwise; see the
  entry above.) The row is its own
  first child under the project header (icon `target`, not clickable); "Next:" shows only in the
  hover; only projects that already have a session appear. A file that can't be used shows no row
  and logs one line per file in a "Session Inbox" output channel (new in this to-do).
- Reason: the file is written by that project's finish-step skill through Claude's Edit tool,
  whose PostToolUse hook event already makes the sidebar update, so the row changes almost at
  once. A hand edit shows within 30 s. This saves the watcher create/dispose code and the open
  question of `createFileSystemWatcher` on folders outside the window's workspace.
- Decided by: the user ("Go with your suggestions"), on Claude's suggestions.
- Rejected: one file watcher per focus file (the to-do's first Approach: instant but more code to
  keep right); the focus in the header's description (it already holds the counts and gets cut off
  in a narrow sidebar).

## 2026-11-03 — Project focus goes in the extension's sidebar, not a standalone app (to-do #18)
- Decision: show each project's "Where we are" line in the sidebar (to-do #18). A richer overview
  (Now/Next for every opted-in project, running or not) goes under "Later" as a webview panel
  inside the extension.
- Reason: projects are switched inside VS Code, where the sidebar already lists every window's
  sessions. A standalone app would be a third copy of the counting rules (after `statusFolder.ts`
  and the tray script) and would need its own install, autostart, updates and GUI tests. The
  tray (to-do #16/#17) already covers "outside VS Code".
- Decided by: the user asked about a standalone GUI app; Claude recommended this, and the user
  agreed ("Go with your suggestions").
- Rejected: a standalone app (Electron is ~100 MB, Tauri needs Rust, WinForms gets clumsy past a
  menu). Revisit only if the overview is often wanted while VS Code is closed.

## 2026-11-03 — Tray looks like the sidebar: codicons from VS Code's font, via `.tray-looks` (to-do #17)
- Decision: the tray badge uses the sidebar's state colours at VS Code's Dark values
  (`list.warningForeground` #CCA700, `charts.green` #89D185, grey for clear) with a black number;
  the menu rows get the state's and the project's codicon. The menu follows Windows' app mode
  (`AppsUseLightTheme`): dark grey with a thin outline, white text and the Dark icon values in dark
  mode (a custom `ToolStripProfessionalRenderer`), WinForms' own look with the Light values
  (#855F00, #388A34) in light mode; rounded corners on Windows 11 (`DwmSetWindowAttribute`). One row per session, the project icon always shown (folder
  by default). The extension reads `codicon.ttf` (`vscode.env.appRoot`/out/media) itself (`cmap` +
  `post` tables, `codicons.ts`) and writes `.tray-looks` into the status folder: font path, the
  state icons, project label (lowercase) -> icon name, and icon name -> character. It does so at
  start and when `sessionInbox.trayIcon` or `sessionInbox.projects` changes. Without the file or
  the font the menu shows text only.
- Reason: one look for both; the name -> character work stays in TypeScript (unit-tested, reuses
  `projectIcon()`), so the PowerShell copy of the rules doesn't grow; no settings.json parsing in
  PowerShell. Characters are read from the installed font, not copied.
- Decided by: the user ("go with your suggestions").
- Rejected: project headers in the menu (a short menu, extra clicks); a hand-copied table of
  characters (drifts with VS Code; only the alias `zap` is listed by hand, as the font has no
  name for it); passing the icons as start arguments (the first tray copy wins and the setting can
  change later); white number on the badge (hard to read on yellow); a OneDrive-style panel (its
  own window with header and two-line rows: far more code than the rest of the tray for a list of
  1-3 rows; can become its own to-do if the dark menu isn't enough).

## 2026-11-03 — Tray: ends with the VS Code that started it; the setting off closes it (to-do #16 B)
- Decision: the extension passes its parent process (VS Code's main process) as `-VsCodePid`, and
  the tray exits when that process ends, instead of when no process named `Code` is left. Started
  by hand without it, it runs until its Exit item. Turning `sessionInbox.trayIcon` off runs the
  script with `-Stop`, which sets a named event (`<mutex>-stop`) the tray checks every tick. Exit
  from the tray menu lasts until a window starts or the setting is turned on again.
- Reason: a process name misses VSCodium, Cursor and other builds (step A's review); a handle to
  the PID can't be fooled by Windows reusing it. The setting must work whichever window started
  the tray.
- Decided by: the user ("go with your suggestions").
- Rejected: restarting the tray from every window regularly (a PowerShell start each time) to
  cover a second VS Code app (Insiders) still running when the first quits; stopping the tray
  when a window's extension host shuts down (that also happens on every reload and window close).

## 2026-11-03 — Tray indicator: a PowerShell script in this repo, started by the extension (to-do #16)
- Decision: the tray icon is `tray/session-tray.ps1` in this repo (WinForms `NotifyIcon`, polls the
  status folder every 2 s, same filter and count as `statusFolder.ts`). It is started by the
  extension when the setting `sessionInbox.trayIcon` is on (default off); a named mutex keeps one
  copy, and it exits when no `Code.exe` is running (replaced, see the entry above). A unit test runs it with `-Once` and compares
  its counts with `countStates(onlyLive(...))`, so the two copies of the rules can't drift apart
  silently.
- Reason: every chat lives in VS Code, so a tray without VS Code always shows 0; tying it to VS
  Code needs nothing in Windows startup. Its data (status files), rules and click hand-off
  (`.reveal`) all belong to this project, so it lives here, not with the personal `notify.ps1`.
- Decided by: the user ("go with your suggestions"; asked whether it belongs in its own repo).
- Rejected: Electron/Node app (~100 MB for one icon, needs a build); a Startup-folder shortcut
  (writes into the user's Startup folder, runs with no VS Code); its own repo (the drift test and
  the status format would span two repos); default on (a public extension shouldn't start a
  background process nobody asked for).

## 2026-11-02 — Install Hooks: "differs", not "out of date"; back up before replacing (to-do #15)
- Decision: a command "Session Inbox: Install Hooks" copies the bundled `session-status.ps1` into
  `~/.claude/hooks/` and adds a new group `{ "hooks": [entry] }` to each of the 5 events in
  `~/.claude/settings.json` that has no hook naming `session-status.ps1` (any path counts). Other
  groups, including `notify.ps1`'s, are not touched. `settings.json` is parsed and rewritten with a
  2-space indent; one that doesn't parse (or whose `hooks` has the wrong shape) is refused and left
  as it is. It is saved once as `settings.json.before-session-inbox` (never overwritten). A hook
  file that differs from the bundled one is backed up to `~/.claude/hooks/backups/` before it is
  replaced. At startup each window shows one warning when something is missing or differs, with
  "Install Hooks" and "Don't ask again" (saved in `globalState` for that bundled hook's hash, so a
  new version asks again). No Uninstall command.
- Reason: a differing hook isn't necessarily older: while developing, the installed hook can be
  newer than the one in the `.vsix`. So the warning only says "differs", and the button (itself the
  confirmation) never loses a version thanks to the backup.
- Decided by: the user ("go with your suggestions" on Claude's questions).
- Rejected: calling it "out of date" (can't be told from the bytes); a version number in the hook
  (one more thing to bump by hand); a second confirmation before replacing (the backup covers it);
  editing inside the existing `notify.ps1` group (touches another hook's entry); keeping comments /
  formatting of `settings.json` (it's plain JSON); an Uninstall command (not asked for).

## 2026-11-02 — A project header gets its own icon, not its own colour (to-do #12)
- Decision: right-click a project header (grouped by project) for "Set Icon…" (a QuickPick of ~25
  curated codicons) or "Reset Icon". Stored in the user setting `sessionInbox.projects`
  (`{ "<project>": { "icon": "map" } }`, scope `application`, key matched ignoring case), so every
  open window redraws at once (`onDidChangeConfiguration`) and it can be edited by hand. The icon
  keeps its state colour. A malformed name falls back to the folder; a well-formed unknown name
  draws an empty icon (VS Code doesn't tell an extension which codicons exist). The entry is an
  object so more fields (colour, display name, pinning) can be added later without a format change.
- Reason: the goal is to tell projects apart at a glance; an icon's shape does that, and leaving the
  colour to the state keeps the "needs you" glance intact.
- Decided by: the user, after asking for the honest drawbacks of custom colours.
- Rejected: a custom colour per project (with yellow forced back while waiting): it hides "done"
  (green, your turn), most of the usable theme colours (`charts.*`) already mean a state, a
  QuickPick can't show colour swatches, and it was ~a third of the work. Now issue
  #59. `globalState` for the setting: no change event, so other windows would only update
  on reload. Colouring the header text (`FileDecorationProvider`): still in reserve (2026-11-01).

## 2026-11-02 — Stacked popups fall down to fill a gap, by gravity (to-do #13)
- Decision: `notify.ps1` was edited in place (fifth exception: `ClaudePopup.Fall()`, a few fields,
  one line in the 500 ms timer tick). On every tick each popup rests 8 px above the nearest other
  folder's popup below it in its column, or in the corner if none; it only moves down, as a jump,
  and not while the mouse is over any popup or over the gap it would fall into. Placement of a new
  popup is unchanged, but the older popup of the same folder now closes after the new one shows
  (`CloseOlder` skips this process's own popups), not before. Backup:
  `~/.claude/hooks/backups/notify.ps1.before-fall-down-2026-11-02`.
- Reason: closing a middle popup left a gap until a new popup happened to land there. The mouse
  guard keeps a popup from dropping under the cursor after an X click (the clicked popup is gone at
  once, so "over a popup" alone missed that case; found in review). Closing the older popup first
  would let the popups above fall into its slot before the replacement shows: the stack would
  reshuffle on every re-notify, or overlap for good if the replacement had already picked that
  slot (found in review).
- Decided by: the user, on Claude's suggestions.
- Rejected: one shared "lowest free spot" rule for placement and ticks (the to-do's first approach):
  each popup is its own process, so with `a b c d` and `b` closed, `c` and `d` would both jump into
  `b`'s slot on the same tick. Gravity moves a stack one level per tick, so they can't collide. A
  slide animation (more code for little gain); a delay after the mouse leaves (the next tick is enough).

## 2026-11-02 — Running chats with no status file are shown as `open`, not counted (to-do #14)
- Decision: a running `~/.claude/sessions/<pid>.json` with `entrypoint: "claude-vscode"` and
  `kind: "interactive"` whose session has no status file is listed with a fourth state, `open`
  (made by the extension, never read from a status file): project from its `cwd`, time from
  `startedAt`. Grey, last, no age in the row; grouped by state the "Open" group starts collapsed.
  Not in the badge or status-bar count; the status-bar tooltip adds "Open (no status yet): N".
  The `status` field (`idle`/`busy`) is not used.
- Reason: after a VS Code restart the restored chats run but no hook fires until their next prompt,
  so the inbox was empty. Their old state is lost; counting 8 "needs you" after a restart is noise.
  `cwd` in `<pid>.json` stays the start folder (measured, docs/research/hooks.md).
- Decided by: the user, on Claude's suggestions.
- Rejected: a `SessionStart` event in the status hook (more hook surface; new tabs showing "Open"
  is accurate anyway); using `status: busy` as `working` (undocumented, and a busy chat writes a
  real status within seconds); collapsing project headers too (VS Code keeps a header's collapse by
  id, so a project could stay collapsed after a waiting chat joins it); CLI chats (Later).
- Known gaps: an open chat in a worktree has no `worktree` tag until its first hook event; a
  leftover `<pid>.json` whose PID is reused by another process would show a ghost "Open" row (no
  leftover file seen so far).

## 2026-11-01 — Re-notify once per wait, from the chat's own window, through `notify.ps1` (to-do #7)
- Decision: a chat in `waiting` longer than `sessionInbox.renotifyMinutes` (default 10, `0` = off)
  gets one more `notify.ps1` popup per wait, sent by the window that has its `project_dir` open, with
  the made-up event `SessionInboxReminder` ("Still waiting (N min): <message>"). `done` chats get
  none. What was sent is kept in memory only. `notify.ps1` is not changed.
- Reason: `notify.ps1` popups already stay up until acted on, so a reminder only covers a popup
  dismissed with X or a window looked at and left; once is enough for that. `done` can sit for hours
  on purpose. The folder rule (as for `.reveal`) keeps several windows from each sending one.
- Decided by: the user, on Claude's suggestions.
- Rejected: repeating reminders (noise over a popup that stays); reminding `done` chats; saving
  "sent" to disk (state for the reload edge case); a new event branch in `notify.ps1` (its `default`
  branch already shows the message).
- Known limit, kept (2026-11-02, user went with Claude's suggestion): `notify.ps1` keeps one popup
  per folder, so a reminder replaces any popup that project shows, also a newer one from another
  chat in the same folder. Rare (two chats in one folder overlapping) and the sidebar lists both;
  merging reminders or changing `notify.ps1` was rejected as more code than the case is worth.

## 2026-11-01 — A click shows the chat's own Claude tab through a `.reveal` file (to-do #9)
- Decision: a popup click (`notify.ps1`) and a sidebar click on another window's chat write
  `~/.claude/session-status/.reveal` (`session_id`, `project_dir`, `at`). Each window's Session Inbox
  watches it; the window that has `project_dir` open, for a request at most 15 s old, runs Claude
  Code's internal command `claude-vscode.primaryEditor.open(<session id>)`, which brings that chat's
  tab to the front (or reopens it as a tab). A sidebar click on a chat of its own window calls the
  command directly. If the command fails or is gone, the window still comes up as before (error
  logged). `notify.ps1` was edited in place for this (fourth exception: `Write-RevealRequest`, a few
  lines in the click handler).
- Reason: Claude Code can reveal a session by id (docs/research/claude-tabs.md), but a `vscode://`
  URI goes to the focused window, and in the wrong one Claude Code opens a second copy of the chat.
  The file reaches the right window, needs no "Allow this URI?" prompt and serves both clicks.
- Decided by: the user, on Claude's suggestions.
- Rejected: opening `vscode://anthropic.claude-code/open?session=<id>` from the popup (simpler, but
  races the focus change, can duplicate the chat, prompts once, and can't serve the sidebar);
  our own URI handler (same routing problem). Known risk: the command is undocumented and may
  change with a Claude Code update.

## 2026-11-01 — A sidebar click opens the folder through VS Code, not `notify.ps1`'s window search (to-do #6)
- Decision: a session row's click runs `vscode.openFolder` on the session's `project_dir` (new
  status-file field) with `forceNewWindow: true`. VS Code focuses the window that already has the
  folder open, or opens a new window. Files without `project_dir` use `cwd` only while its last part
  is the project folder; otherwise a message says the folder isn't known yet. Only session rows
  react; project headers keep expand/collapse. Sessions from a plain terminal open the same way. The
  status bar item's click opens the sidebar (`workbench.view.extension.sessionInbox`).
- Reason: all VS Code windows run in one main process, and the user's click in one of them lets it
  take the foreground, so none of `notify.ps1`'s focus fallbacks are needed; "open if no window"
  comes free. Reusing `notify.ps1`'s method would start PowerShell and compile C# per click (~1 s)
  and copy ~100 lines of focus code.
- Decided by: the user, on Claude's suggestions.
- Rejected: `notify.ps1`'s title search + `SetForegroundWindow` (slower, duplicated); a click on a
  project header (it already expands/collapses). Known limit: a window opened from a
  `.code-workspace` file isn't matched by folder, so a click opens a second window; left for now.

## 2026-11-01 — Exception: `notify.ps1` popups show a character picture (to-do #11)
- Decision: `notify.ps1` was edited in place (third exception). A 96 px picture sits left of the
  text: `notify-images/<event>.png`, else `notify-images/default.png`, else no picture and the popup
  exactly as before. With a picture the popup is 104 px wider (524 px at 100%); the text keeps its
  width. Still, not animated. `default.png` is a 192 px head-and-neck crop of the user's picture,
  kept next to the 1.3 MB original. Details: docs/research/hooks.md, "Character picture in the popup".
- Reason: the user wanted "an anime girl talking picture next to the notifications", as if she says
  the persona opening line.
- Decided by: the user (approved editing it and all of Claude's suggestions: crop, per-event names
  with a default fallback, still first, wider popup).
- Rejected: narrower text instead of a wider popup (4 lines would no longer fit); a separate
  picture per event now (only one picture exists; per-event files need no code later); the
  animated GIF for now (no frames exist; now issue #58); scaling the 1.3 MB
  original on every popup (a small pre-cut copy loads faster).
- Backups: `~/.claude/hooks/backups/notify.ps1.before-picture-2026-11-01` and
  `notify.ps1.picture-2026-11-01`. Installed with a shell copy; hash checked.
- Addendum, same day (user's follow-up, "since it's tall enough, shouldn't we use the bigger
  original picture?"): `default.png` is now a taller cut, 96×132 (saved 192×264), top-aligned and cut
  off by the popup, so she fills a 4-line popup and a 2-line one looks as before. Any picture is
  96 px wide and as tall as its shape. Rejected: loading the 1.3 MB original (decoded on every
  popup, and resolution was not the problem); a bigger square that grows with the popup (the popup
  would widen with its height and stacked popups would have ragged left edges). Backups:
  `notify.ps1.before-tall-picture-2026-11-01`, `notify.ps1.tall-picture-2026-11-01`,
  `default.png.square-2026-11-01`.

## 2026-11-01 — Exception: both hooks name the project by the folder the chat started in
- Decision: `notify.ps1` and `session-status.ps1` take the project folder from
  `$env:CLAUDE_PROJECT_DIR`, else from the chat's `~/.claude/sessions/*.json` (matched by
  `sessionId`, its `cwd`), else the payload `cwd` as before. One `Project-Dir` function, copied
  word for word into both. The status file's `cwd` stays the payload's (current shell folder);
  `folder`, `worktree` and `worktree_name` come from the start folder.
- Reason: the payload `cwd` follows the chat's shell; after a `cd extension` a click logged
  `no VS Code window found` because the popup was named "extension" (docs/research/hooks.md).
  `CLAUDE_PROJECT_DIR` was measured set for hooks in the VS Code extension and stayed on the
  repo root while `cwd` was the subfolder; the session-file fallback was tested with a fake payload.
  No measurable cost on the status writer (404-499 ms per run either way, mostly powershell.exe start).
- Decided by: the user, on Claude's suggestion (asked to fix the window not coming to front).
  Changing `notify.ps1` is an exception to "never modify it"; backups in `~/.claude/hooks/backups/`:
  `*.before-project-dir-2026-11-01` and `notify.ps1.project-dir-2026-11-01`.
- Rejected: walking up the folders until a VS Code window matches (fixes only the click, and a
  window search is too slow for the status writer); the git root (wrong when a window opens a
  subfolder of a repo).

## 2026-11-01 — To-do #8 groups by project instead of sorting by name
- Decision: the sidebar's title-bar button switches between grouping by state (Waiting / Done /
  Working, oldest first; the default) and grouping by project: one header per row label (the
  folder; a worktree is its own project; true only when its root is opened, see 2026-12-20,
  to-do #48), A-Z ignoring case with numbers by value, the header's
  description summing up its states (`1 waiting · 1 done`), sessions underneath ordered waiting,
  done, working, oldest first. Two levels, no state sub-groups. Saved in `globalState`; other open
  windows follow only after a reload (`globalState` has no change event). Headers get a folder
  icon in the colour of their most urgent state; row icons are coloured too (waiting
  `list.warningForeground`, done `charts.green`, working `charts.blue`); rows under a project are
  labelled with their state, not the project name again.
- Reason: the user wants a quick glance at one project's status; a name sort inside state groups
  (built first) still scatters a project over three groups.
- Decided by: the user, on Claude's suggestions (to-do #8, after testing the sort).
- Header look: the user asked for clearer headers (indent, bold, colour or dividers). A tree view
  can't set bold, label colour, dividers or indent (`workbench.tree.indent` is a global user
  setting), so: an icon on headers and no repeated names in rows; then, asked for colour, coloured
  icons. Kept in reserve, user to decide after seeing the icons: colouring the header text through
  a `FileDecorationProvider` (a workaround, ~25 lines; a list of green names may feel loud).
- Rejected: project > state > sessions (three levels): most projects have one or two sessions, so
  a state level mostly repeats the row's state icon; sorting by name inside the state groups (the
  original plan): replaced by the grouping; projects needing you first: positions would jump, which
  defeats the glance; worktrees under their main repo: the status file doesn't record the main
  repo, so it needs a hook change (possible later to-do).

## 2026-11-01 — Sidebar sorts oldest first inside each state group
- Decision: inside Waiting / Done / Working, the session with the oldest `timestamp` comes first;
  rows without a readable timestamp go last.
- Reason: the session that has waited longest is the one most likely forgotten; one line of code,
  and to-do #8 (sort by name or time) keeps it as its "by time" mode.
- Decided by: the user, on Claude's suggestion (to-do #5 step B).
- Rejected: file-name order (what the status bar read gives): looks random to the user.

## 2026-11-01 — Leftover status files are hidden when their chat process is gone
- Decision: the extension reads Claude Code's own `~/.claude/sessions/<pid>.json` files (`pid`,
  `sessionId`) and counts a status file only if its session has a running process (checked with
  `process.kill(pid, 0)`). It hides, never deletes. Fail-safe: if that folder is missing or empty, or
  any of its files can't be read (mid-write) or lacks a valid `pid`/`sessionId`, nothing is
  hidden on that refresh. It watches that folder too (a process that
  exits removes its file) and re-checks every 30 s (a killed process may leave its file). No age
  limit; no manual "clear" now (fits the sidebar, to-do #5). Tests use
  `SESSION_INBOX_SESSIONS_DIR`.
- Reason: a process check works however a chat ended (tab, window, quit, crash), so the close
  paths that skip `SessionEnd` don't have to be known; hiding means a wrong guess never loses an
  open chat. Research: docs/research/hooks.md.
- Decided by: the user, on Claude's suggestions (to-do #10).
- Rejected: the hook recording its own `claude.exe` PID by walking up its parent processes
  (independent of Claude's internal format, but a process lookup on every `PostToolUse`, est. a
  few hundred ms, not measured); matching `--resume=` on the command line (new chats don't have
  it); an age limit for `done` files (a chat left open overnight really is waiting); deleting the
  files (a wrong guess would lose a live chat's status).
- Risk: `~/.claude/sessions/` is undocumented and may change in a Claude Code update; the fail-safe
  then shows leftovers again rather than hiding live chats.

## 2026-11-01 — GUI test: Playwright drives a pinned VS Code
- Decision: `@vscode/test-electron` only downloads VS Code `1.144.0` (pinned, bumped by hand);
  `playwright-core` launches it with the extension and checks and screenshots the real workbench
  DOM. Test files are `*.gui.ts`, run by `node --test` with Node's type stripping.
- Reason: tests inside the extension host can't see the rendered window or take screenshots.
  Pinning avoids re-downloading ~350 MB after every VS Code release.
- Decided by: the user, on Claude's suggestion.
- Rejected: extension-host tests only (no screenshots, no check of what's drawn); downloading
  "stable" (re-download per release); 1.100.0 as the test version (it could be added later as a
  second run); a separate build step for the test files (Node 26 runs them directly).

## 2026-11-01 — Publisher id `session-inbox`; no `repository` link until release
- Decision: `extension/package.json` uses publisher `session-inbox` (not created on the Marketplace
  yet) and has no `repository` field; `npm run package` passes `--allow-missing-repository`.
- Reason: both are public. The publisher id must not be the GitHub login or real name, nor contain
  "claude" (it would look official). The only repo URL contains the GitHub login, which tracked
  files must not hold. Whether to publish at all is open (to-do
  #25).
- Decided by: the user, on Claude's suggestion.
- Rejected: the GitHub login as publisher id; the GitHub repo URL in package.json now.

## 2026-11-01 — TypeScript pinned to `~6.0.x`; VS Code minimum `^1.100.0`
- Decision: `typescript ~6.0.3`; `engines.vscode ^1.100.0` with `@types/vscode ~1.100.0` and
  `@types/node ~20.17.0` (no 20.18 types exist; see docs/research/extension-toolchain.md).
- Reason: typescript-eslint 8.72.1 supports only `typescript <6.1.0` (npm `latest` is 7.0.2;
  docs/research/extension-toolchain.md). The APIs this project needs are old, so a lower VS Code
  minimum lets more installs use it; matching the types to the minimum makes the compiler reject
  newer APIs.
- Decided by: the user, on Claude's suggestion.
- Rejected: TypeScript 7 (outside typescript-eslint's peer range); `^1.144.0`, the installed
  version (would exclude older VS Code for no gain).

## 2026-11-01 — Exception: `notify.ps1` popups are taller and show more of the reply
- Decision: `notify.ps1` was edited in place. The `Stop` popup now shows the start of the reply:
  the first line (the headline) on its own line, then the next lines as one paragraph, up to 280
  characters, stopping at a code block, an insight block or a table. The popup fits its text: 2 to 4
  body lines, 420×96 to 420×132 px at 100% scale (it was always 420×96 with 2 lines; a fixed 4 lines
  left short messages mostly empty). The log stays one line per call. The rule "never modify
  `notify.ps1`" still holds for regular project work.
- Reason: the user wanted more information in the popup, next to the persona opening line. It is
  the user's own hook.
- Decided by: the user (approved editing it, and Claude's suggested size).
- Rejected: a much bigger popup (popups of several projects stack on the side monitor); dropping
  the "persona + headline" first-line rule in the user's output styles (without it, extra lines
  would mostly show more flavor and Markdown).
- Backups (the file is untracked): `~/.claude/hooks/backups/notify.ps1.original-2026-11-01` and
  `notify.ps1.taller-2026-11-01`. Install a new version with a shell copy, not the Edit tool: the
  first in-place edit was silently reset to the original once (docs/research/hooks.md, "Editing
  files in `~/.claude/hooks/`").

## 2026-11-01 — Exception: `notify.ps1` gets a focus fallback when a popup click is refused
- Decision: `BringToFront` in `notify.ps1` checks that the window really came to the front, and
  when Windows refuses, it tries `AttachThreadInput` to the front window's thread, then an Alt tap.
  The log names the attempt that worked. The popup itself still never takes focus.
- Reason: 22 of 203 popup clicks were refused. The existing empty-input retry never rescued one
  (0 in the log), and in a live test it returned success while the old window stayed in front.
  Alt tap and `AttachThreadInput` both brought a refused window to the front (one run each;
  docs/research/hooks.md, "Popup click refused by Windows").
- Decided by: the user asked for the fix (either fallback); Claude chose to use both, attach first.
- Rejected: leaving it as it was (the empty-input retry doesn't work); the Alt tap first (a lone
  Alt can open the old window's menu bar or reach a game, so it goes last); changing the system's
  foreground-lock timeout (a system-wide setting, for one script).
- Backups: `~/.claude/hooks/backups/notify.ps1.before-focus-fallback-2026-11-01` and
  `notify.ps1.focus-fallback-2026-11-01`. Installed with a shell copy; hash checked.

## 2026-11-01 — The status hook runs synchronously, not `async`
- Reason: a turn fires `PostToolUse` (`working`) and then `Stop` (`done`). With `async: true`, a
  slow `working` process can finish after `done` and leave a finished session stuck as `working`.
  A synchronous hook finishes before the next event fires, so the last state wins. Cost: ~374 ms
  per call (measured 2026-11-01), almost all of it `powershell.exe` startup.
- Decided by: the user, on Claude's suggestion.
- Rejected: `async: true` like `notify.ps1` (out-of-order writes). `notify.ps1` stays async: it
  only shows popups, so its order doesn't matter.

## 2026-11-01 — `PostToolUse` writes on every tool call, no throttle yet
- Reason: measure before adding complexity. Revisit if ~374 ms per tool call is noticeable in real
  use; the options are in docs/research/hooks.md ("Measured cost").
- Decided by: the user.
- Rejected: throttling up front (complexity before any evidence of a problem).

## 2026-11-01 — The status hook lives in the repo; `~/.claude/hooks/` holds an installed copy
- Decision: `hooks/session-status.ps1` in the repo is the source; install or update it by copying it
  to `~/.claude/hooks/`. Status files go to `~/.claude/session-status/`.
- Reason: the hook is a project deliverable, so it should be version-controlled and shippable.
  `notify.ps1` is the user's own pre-existing hook and stays untracked.
- Decided by: the user, on Claude's suggestion.
- Rejected: keeping the script only in `~/.claude/hooks/` (no version control, nothing to ship).

## 2026-11-01 — "Waiting" is driven by the `PermissionRequest` event, not `Notification`
- Reason: the build spec asked to hook the `Notification` event, but the author's own `notify.ps1`
  documents (measured 2026-10-31) that the VS Code extension never fires `Notification` — no event
  in 4 minutes of idle chats, while `Stop` fired after every reply. Permission prompts and Claude's
  questions (AskUserQuestion) arrive through `PermissionRequest`.
- Decided by: the user.
- Rejected: hooking `Notification` as literally written (it would never fire, so no status would
  ever be written on a permission prompt).

## 2026-11-01 — Three session states; the inbox counts `waiting` + `done`
- Decision: a session is `waiting` (blocked on a permission prompt or a question — urgent, shown
  with `⚠`), `done` (reply finished, your turn — also counts toward the inbox, shown dimmer), or
  `working` (actively running — not counted). The status bar count and sidebar include both
  `waiting` and `done`.
- Reason: the real problem is forgetting to go back *after Claude finishes a reply*, not only at a
  permission prompt. Counting only permission prompts would miss the most common case.
- Decided by: the user (chose option A over "only permission/question counts as waiting").
- Rejected: `Stop` = done and dropped from the inbox (the author's literal spec) — it would hide
  the finished-reply sessions that are the main thing being forgotten.

## 2026-11-01 — A standalone app is "Later", and only a lightweight tray indicator
- Decision: no standalone app in the first versions. If revisited, scope it to a small system-tray
  indicator that reads the same `session-status/` folder, not a full application.
- Reason: the persistent cross-window signal is already covered by the existing `notify.ps1` popups
  plus the planned sidebar; a full app would duplicate them and add a second process to maintain.
  The one genuine gain — a glanceable count when no VS Code window is focused — is cheap to add
  later because the status files are plain files any process can read.
- Decided by: the user asked; Claude recommended deferring and scoping down.
- Rejected: building a standalone app now.

## 2026-11-01 — The status bar watches the status folder; leftover files are not handled yet
(Leftover files: handled since to-do #10, see "Leftover status files are hidden" above.)
- Decision: the extension watches `~/.claude/session-status/` with Node's `fs.watch` and re-reads
  the whole folder ~100 ms after a change. While the folder is missing it checks every 5 s. The
  item shows `$(warning) N waiting` on the yellow warning background, or `$(check) all clear`; the
  tooltip holds the counts only. Tests point the extension at a temp folder through the
  `SESSION_INBOX_STATUS_DIR` environment variable (test-only, not a user setting).
- Reason: the count should change when the popup fires; a few small files make a full re-read
  cheap, and re-reading avoids tracking single file events (Windows sends several per write).
- Decided by: the user, on Claude's suggestions (to-do #4).
- Rejected: polling every 2 s (simpler, but up to 2 s late); listing sessions in the tooltip (the
  sidebar, to-do #5, does that); ignoring old `done` files by age now (guessing: first check
  whether files really get left behind when a window closes without `SessionEnd`).
