# Session Inbox

A persistent "waiting on you" inbox for Claude Code sessions across VS Code windows.
Status files written by global hooks; a VS Code extension shows them in a status bar and
sidebar so a session that needs you stays visible until you actually act.

Don't build issues labelled `someday` until asked.

## User and environment
- OS: Windows 11 Home. Shell: PowerShell in the VS Code terminal (give copy-ready commands).
- Node v26.13.0 / npm 11.20.0, installed at `C:\Program Files\nodejs\`, which is on the Machine
  PATH. A VS Code started before that PATH change passes the old PATH to every terminal, task (F5)
  and Claude shell ("npm is not recognized") until VS Code is fully quit and restarted
  (Reload Window is not enough). Seen 2026-11-01.
- Extension language: TypeScript, bundled with esbuild, linted with ESLint, packaged with
  `@vscode/vsce`.
- Hooks: Windows PowerShell 5.1 scripts in `~/.claude/hooks/`, wired in `~/.claude/settings.json`.
- Real/personal paths: docs/local.md (gitignored). This project is *about* `~/.claude/`, so all
  tracked files use generic `~/.claude/...` paths, never a real user folder.

## Working style
- Tracker: GitHub issues in this repo, board "Session Inbox" (user project 6), release milestone "Public release" (made with its first item); rules in docs/tracker.md. #N = To do N.
- One issue per chat, built with the /build-issue skill (`/build-issue N`, or
  `/build-issue N, step B` for one step of a bigger issue). New issues via /add-issue.
- Commit after each working step. End a step with the finish-step skill.
- Extend the existing notification hook (`~/.claude/hooks/notify.ps1`); never modify or replace it
  in project work. (Exceptions, asked for by the user: taller popups, the focus fallback,
  naming by start folder, the popup picture and the `.reveal` click hand-off, docs/decisions.md
  2026-11-01; stacked popups fall down, 2026-11-02.)

## Build specifics
- **Checks** (run from the `extension/` folder once it exists):
  - Fast, after edits: `npm run lint` (~5s).
  - Per step: `npm run compile` (esbuild bundle only, ~1s) + `npx tsc --noEmit` (type-check,
    ~2s); `npm test` (unit tests, `test/unit/*.test.ts`, ~1s). `npm run package` builds a `.vsix` (Marketplace manifest
    check).
  - Run the extension: `F5` from the repo root (`.vscode/launch.json`). F5 disables other
    extensions, so anything that needs Claude Code is tested from the installed `.vsix`.
  - Hooks have no build; verify by piping a fake payload and checking the written file
    (see docs/research/hooks.md).
  - GUI test, every step (~90 s, 37 tests): `npm run test:gui` (`test/gui/*.gui.ts`; opens a VS Code window
    briefly). A UI change gets a step in it. A failed `sidebar.gui.ts` test prints a timeline and
    saves a PNG in `$env:TEMP\session-inbox-gui-failures\`. Details: docs/research/gui-testing.md.
  - Screenshots: `npm run screenshots` (or `-- statusbar` / `-- sidebar` / `-- window`) → PNGs in
    `$env:TEMP\session-inbox-shots\`, paths printed. Estimated cost: statusbar ~25 tokens,
    sidebar ~390, window ~2,900.
- **Dev port:** N/A — a VS Code extension runs in the Extension Development Host, no web server.
- **Docs to update when behaviour changes:** docs/guide.md (each feature in detail, Install
  Hooks, the popup-hook format), README.md (the one-line Features list, Install and run, the
  Settings table: one row per setting, Credits), docs/research/hooks.md (hook/event behaviour),
  CHANGELOG.md (a line under Unreleased for a change users see).
- **Must keep working:** the existing `notify.ps1` popups must still fire (taller since
  2026-11-01, see docs/decisions.md); the
  status-writer must stay fast (it runs on every PostToolUse).
- **Review checklist:** none yet — use the built-in code-review skill. Add docs/review.md once
  the project has its own rules.
- Release steps: docs/research/distribution.md, "Release steps (each version)"

## Status
Now and next: the In progress and Todo cards on the board (docs/tracker.md).

## Decisions
One line each; reasons, who decided and what was rejected: docs/decisions.md.
- "Waiting" is driven by the `PermissionRequest` event, not `Notification` (which never fires in
  the VS Code extension).
- Three session states: `waiting` (blocked on permission/question), `done` (reply finished, your
  turn), `working`. The inbox counts `waiting` + `done`, except the `done` of a project with a
  hand-set status (parked: listed under "Parked", not counted). A fourth, `open` (running VS Code chat
  with no status file yet), is made by the extension only and never counted. A `done` whose
  `background` > 0 (tasks running at `Stop`) is read as `working` until the chat restarts or
  45 min pass.
- The status hook runs synchronously so events stay in order; `notify.ps1` stays async.
- `hooks/session-status.ps1` in the repo is the source: edit it there, then copy it to
  `~/.claude/hooks/`.
- Hooks name the project by the chat's start folder (`CLAUDE_PROJECT_DIR`), never the payload
  `cwd`, which follows the shell into subfolders.
- TypeScript stays on `~6.0.x` until typescript-eslint supports 7. VS Code minimum `^1.100.0`,
  with `@types/vscode` pinned to the same version and `@types/node` to `~20.17` (not newer).
- Distribution: a `.vsix` on a GitHub release, tagged `v<version>`; `repository` is set; README
  installs and updates with one PowerShell line (latest release, asset picked by `.vsix` name) and
  names no version. The
  Marketplace (publisher id `session-inbox`, not created) is issue #52 (`someday`).
- A new version is made with the global `/release` skill; finish-step suggests it when a finished
  to-do leaves user-visible lines under Unreleased. No release automation (CI) until asked.
- Tests never read the real status folder: they set `SESSION_INBOX_STATUS_DIR` to a temp folder
  (and `SESSION_INBOX_SESSIONS_DIR` for `~/.claude/sessions/`).
- A status file counts only while its chat process runs (`~/.claude/sessions/<pid>.json`, and that
  PID's process started within 1 s of the file's `procStart`); leftovers are hidden, never deleted,
  and nothing is hidden if that folder is missing, empty or unreadable, or a start time can't be told
  (except files `SessionEnd` kept, below).
- `SessionEnd` keeps the status file as `done` with `ended` (working/waiting: "Interrupted";
  working also gets the end time), so a restored chat is your turn again; only for VS Code chats
  (`CLAUDE_CODE_ENTRYPOINT` unset or `claude-vscode`). Such a file counts only once every process of
  its chat started after `ended`, is hidden when running chats can't be told, and the hook deletes
  those over 7 days old that no `~/.claude/sessions` file names (to-dos #35, #37).
- Sidebar: one title-bar button switches grouping by state (default) / by project, saved in
  `globalState`; a project is the row label (folder leaf), case-insensitive, A-Z; same-named
  running folders are a project each, shown `name (first differing parent)`, settings by plain name
  except name and order (to-dos #48, #50).
- The sidebar redraws only when a row's look or its commands' data changes (a working chat's time
  and tool don't count); working rows are A-Z, not by last activity; a right-click command that
  gets no row says so (to-do #39).
- Sidebar click opens `project_dir` with `vscode.openFolder` (VS Code focuses an open window), not
  `notify.ps1`'s window search. A project header folds on a click, except a closed project's: its
  name opens the folder and only its arrow folds (to-do #45).
- A click shows the chat's own tab via `~/.claude/session-status/.reveal`, acted on only by the
  window that has its `project_dir` open (Claude's `claude-vscode.primaryEditor.open`), not a URI.
- Grouped by project, a dragged header takes the place of the project it's dropped on; the order is
  the user setting `sessionInbox.projectOrder` (names, case ignored; unlisted after, A-Z); grouped
  by state nothing reorders, and the tray keeps its own order.
- Dividers are flat rows kept in `sessionInbox.projectOrder` as `{ "divider": text, "color"? }`
  among the names, dragged like headers; drawn `── text ──` or (setting `dividerStyle`) as three
  rows; grouped by project only, never foldable sections (to-do #42).
- Search Sessions… is a `QuickPick` built from the sidebar's data when it opens (chats, then
  projects); a pick does what a row click does; the tree is never filtered (to-do #46).
- Row menus (`view/item/context`) never use `config.*` keys in `when`: every default configuration
  change would re-render all rows; such state goes in the row's `contextValue` (to-do #43).
- A project header can get its own icon (setting `sessionInbox.projects`), never its own colour:
  the colour stays the state.
- A project can get its own `name` (Rename…), shown and sorted A-Z by it; one of same-named folders
  is named and ordered under `name|folder` (`copyKey`), else by plain name; status, icon and clicks
  stay keyed by the folder name; the tray keeps the folder name (to-do #50).
- Install Hooks says a hook "differs" (never "out of date": the installed one may be newer) and
  backs up what it replaces; it adds only missing entries and refuses a `settings.json` that
  doesn't parse.
- The tray icon (`tray/session-tray.ps1`) is started by the extension only while
  `sessionInbox.trayIcon` is on (default off), one copy by mutex, and ends with the VS Code that
  started it; its counting rules copy `statusFolder.ts`, kept equal by `test/unit/tray.test.ts`.
- A window starts the tray only after every `-Stop` it sent has exited, and sends a second `-Stop`
  15 s after the setting is turned off, if it's still off (`trayFollower`).
- The tray draws the sidebar's codicons from VS Code's own `codicon.ttf`; the extension writes the
  names, characters and font path into `~/.claude/session-status/.tray-looks` (no `.json`, so no
  reader takes it for a status), and the script only looks them up.
- A project's focus row comes from its `docs/todo.md` with no setting (`sessionInbox.projects` →
  `focus` only overrides: another path, or `false`); re-read on every sidebar update, never
  watched or written by the extension; only a hand-set path logs problems.
- No popup hook is shipped: reminders and popup clicks need the user's own `notify.ps1` (README
  "Optional: desktop popups", format in docs/guide.md); a missing one is said once per window, on the first failed reminder.
- GUI test: Playwright drives a VS Code pinned in `test/gui/launch.ts` (bump by hand), downloaded
  by `@vscode/test-electron`.
- A GUI-test VS Code that doesn't close within 15 s is killed with a `WARNING:` line and the run
  still passes; `test:gui` runs with `--test-force-exit`.
- A flaky GUI test is fixed by its cause, never retried; `sidebar.gui.ts` waits for a still tree
  before each right-click and starts each test clean.
- README pictures (`docs/images/`) are unedited `npm run screenshots` output: change
  `screenshots.ts`, never the PNG; `extension/README.md` shows them by absolute `…/raw/HEAD/…`
  URLs (vsce ignores `repository.directory`).
- README.md keeps the headings "Install and run" and "Optional: desktop popups" (the released
  `extension/README.md` links to their anchors); user install and Development are separate sections.
- README.md lists each feature in one or two lines with no edge cases or numbers that change often
  (a default such as 10 minutes is fine), linking to its
  section in docs/guide.md, which holds the details; a guide heading is renamed only with its links.
- A hand-set project status (`sessionInbox.projects` → `status` + the `folder` it was set from)
  follows the project's name, coloured by its `statusColor` through a file decoration (the icon
  keeps the state colour); with no chat running the project stays in the Sessions tree as
  "Closed", not counted; cleared only by hand. A preset status saves its colour too.
- A `done` or `open` chat can be marked for later (right-click): `~/.claude/session-status/.later`
  holds its reply time (done) or the click time (open); while its status file is no newer (or gone,
  as after a restart) it isn't counted (the tray copies the rule); a newer hook write ends it, and
  the first window to see that removes the mark.
- An Open chat can be marked as your turn (right-click): the extension creates its status file as
  the hook would (`done`, `marked: true`), only when it has none (hard link, never replaces), and
  Remove Your Turn deletes it only while it still has `marked`; the tray needs no change.
- CHANGELOG.md (Keep a Changelog) lives at the root only; `vscode:prepublish` copies it into
  `extension/` (gitignored) for the `.vsix`. First version `0.1.0`; link references at the bottom
  point at the GitHub tags.

## Project docs
README.md, docs/guide.md (the user guide: every feature in detail), docs/local.md, docs/tracker.md
(rules for the issues), docs/archive/ (to-do files from before 2026-12-23, read only when an issue
or doc names one), docs/decisions.md, docs/research/ (one file per topic).

## Never in tracked files
- Real name, pseudonym-to-keep-separate, and personal paths (always → docs/local.md).
- The GitHub login used for pushes: write "gh (signed in)" / "a personal account"; it goes in
  docs/local.md. Current files only — old commits that hold it are fine. Exception: the repo URL
  where a link to the repo is needed (`repository`, README release link and install command,
  CHANGELOG link references, `extension/README.md`; docs/decisions.md 2026-11-03, 2026-12-07).
