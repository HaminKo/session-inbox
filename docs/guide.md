# Session Inbox user guide

What each part of Session Inbox does, in detail. How to install it and the settings: the
[README](../README.md).

## Status bar

- Shows `⚠ N waiting` (highlighted) or `✓ all clear` in every VS Code window, live.
- N counts sessions waiting on you (a permission prompt or a question) and finished replies: both
  are your turn.
- A reply that ends while Claude still runs a background task (a command, an agent or a monitor
  it will report on) counts as working, with "background task" in its sidebar row. It counts as
  done again when Claude's next reply has no task running, when the chat restarts (the task dies
  with it), or 45 minutes after the reply.
- A chat you marked for later in the sidebar isn't counted until it does something new
  ([Mark for later](#mark-for-later)).
- Hover for how many are waiting / done / working; click it to open the sidebar.
- A chat whose process has ended (window closed, or VS Code quit without the hook's cleanup) is
  not counted, even when Windows has since given its process number to another program.

## Sidebar

- The Session Inbox icon in the Activity Bar (badge: waiting + done) opens a list of every running
  session across all windows. With none, it says "No Claude Code sessions running."
- **By state** (default): groups Waiting, Done and Working, in that order. Each session shows its
  folder, a `worktree` tag, how long it has waited, and its message. Inside a group the one that
  has waited longest comes first; working chats are listed A-Z.
- A right-click command can't act when the list changes at the very moment you click it; it then
  says "the list changed just as you clicked" and you can simply try again.
- **By project:** a button in the sidebar's title bar switches to one header per project folder,
  A-Z (or your own order, below), with a summary such as `1 waiting · 1 done` and its sessions underneath, each named by its
  state. The header's folder icon has the colour of its
  most urgent state: yellow waiting, green done, blue working, grey open. The choice is saved for
  all windows (others pick it up when they reload).
- **Same-named folders:** when two running chats started in different folders with the same name
  (a repo subfolder opened in the repo and in its worktrees, such as `repo\maps\game` and
  `repo-lane-1\maps\game`), each folder is a project of its own, named with the parent folder that
  tells them apart: `game (repo)` and `game (repo-lane-1)`. Rows grouped by state and Search
  Sessions… use the same names. Icon and status are kept by name, so they apply to every copy. Each
  copy can be dragged on its own and get its own name (below). The tray menu still shows the plain
  name.
- **Your own project order:** grouped by project, drag a project header onto another project (its
  header or any row under it). It takes that project's place: dragged down it lands below it,
  dragged up above it. Drop it on the empty space below the list to put it last. The order is the
  same in every window at once and stays after a restart; a project that wasn't there when you
  dragged comes after the others, A-Z. **Reset Project Order and Dividers** in the sidebar's **…**
  menu goes back to A-Z and removes the dividers (below). The order is stored in the setting
  `sessionInbox.projectOrder`, a list of project names and dividers. Grouped by state, the order is by waiting
  time and dragging does nothing.
- **Dividers:** grouped by project, right-click a project header for **Add Divider Above…** and type
  its text, e.g. `Work`; or choose **Add Divider…** in the sidebar's **…** menu (also in the Command
  Palette), which puts it last, to be dragged into place. The divider is a row of its own between the project headers, its text with
  a line on both sides: `── Work ──────`. The line starts at the icon column, the farthest left a
  row in VS Code's sidebar can draw (the arrow column stays empty on every row). Drag it like a project header; a project dropped on it
  takes its place, so dragged down it becomes the first under the divider, dragged up the last
  above it. Right-click a divider for **Rename Divider…**, **Set Divider Color…** (the colours a
  project status offers, for its text and lines; **No color** takes it away) or **Remove
  Divider**. The colour is only the divider's: the projects under it keep their state colours. A
  divider stays when none of its projects has a chat running, so you can still drop projects on
  it; a new project comes after the last one. Dividers are kept in `sessionInbox.projectOrder`
  among the names, each as `{ "divider": "Work" }` (with `"color": "charts.purple"` when it has
  one), so they are the same in every window. Grouped by state, and in the tray, there are no
  dividers.
- **Divider style:** dividers are drawn as one row (`inline`, the default) or as three: a line above
  the text and a line below it (`aboveAndBelow`), which stands out more but takes more room.
  Right-click any divider for **Show Dividers with Lines Above and Below** or **Show Dividers in
  One Row**; it switches all dividers and is saved in the setting `sessionInbox.dividerStyle`. All
  three rows act as the divider: drag, drop and right-click work on any of them.
- **Project status:** see [Project status](#project-status) below; it follows the project's name,
  e.g. `PeacefreeWeb · On hold`, in a colour you pick.
- **Project names:** right-click a project header for **Rename…** and type a name, e.g.
  `Session Inbox` for the folder `session-inbox`. The sidebar shows it in place of the folder name
  in every window (also on the rows grouped by state and in Search Sessions…, where the folder name
  still finds it), and sorts the project A-Z by it. Hover the header for the folder. Clear the name
  to go back to the folder name. Your project order, icon and status stay as they were: they are
  kept by folder name. It's stored in the setting `sessionInbox.projects`
  (`{ "session-inbox": { "name": "Session Inbox" } }`). On one of same-named folders (above),
  Rename… names that folder only, shown without the brackets; it's kept under the name and the
  folder (`"session-inbox|c:/work/session-inbox-lane-1"`) and stays until you clear it, also when
  the other copies close. The tray menu and popups still show the folder name.
- **Project icons:** right-click a project header for **Set Icon…** (a pick of ~25 icons, such as a
  map or a globe) or **Reset Icon**. The icon keeps the state colour and changes in every open
  window at once. It's stored in the setting `sessionInbox.projects`
  (`{ "sc-map-library": { "icon": "map" } }`), where any other
  [codicon](https://code.visualstudio.com/api/references/icons-in-labels#icon-listing) name can
  be typed by hand.
- **"Open" chats:** a chat that is open but has no status (a new tab before its first prompt, or a
  restored chat whose status is gone, see [After a VS Code restart](#after-a-vs-code-restart)) is
  shown in grey as "Open", last (grouped by state: an
  "Open" group that starts collapsed). It isn't counted in the badge or the status bar, and moves
  to its real state with its next prompt or tool call.

## Where a project stands

Grouped by project, the first row under a project's header (a target icon) shows where that
project stands, with no setting: the `Now:` line of the `## Where we are` section in the project's
`docs/todo.md`.

```markdown
## Where we are
- Now: To do 31, step F3b4b (Run translated)
- Next: To do 37, 11, 59
- Updated: 2026-11-03
```

- Hover the row for the whole section, with a note when its `Updated:` date is more than 14 days
  old.
- The file is re-read with every session event and every 30 s, and never written. A project
  without that file or section simply shows no row.
- Kept elsewhere? Add `"focus": "notes/status.md"` to the project's entry in
  `sessionInbox.projects` (a markdown file, path relative to the project folder). A problem with a
  path set this way gets one line in the "Session Inbox" output channel.
- `"focus": false` turns the row off.

## After a VS Code restart

A VS Code restart (an update, Reload Window, a quit) ends every chat's process. Each chat comes back
the way it was:

- A finished chat still counts as your turn, with its last message and time, until it does
  something new.
- A chat that was working, or waiting on a permission or a question, was cut off and now waits for
  you: it comes back as finished, with "Interrupted" in its row. A working one shows the time it
  was cut off.
- VS Code starts only the visible chat tab of each window; the others show up when you click them.
  One you don't click for a week comes back as "Open".
- Closing a chat tab keeps its status the same way, hidden while the chat isn't open. Reopened from
  Claude's past conversations within a week, it shows as it was when you closed it.
- Only chats in VS Code are kept. A Claude run in a terminal or another app leaves nothing behind
  when it ends.
- Not your turn after all? Use [Mark for later](#mark-for-later).
- Your turn, but it came back as "Open"? Use [Mark as your turn](#mark-as-your-turn).
- This needs the current hook: when the extension says the hook differs, run **Install Hooks**
  again.

## Mark for later

A finished chat counts as your turn until it does something new, also after a VS Code restart.
When a chat isn't your turn yet (it handed its work to a worktree window, or you can't test it
right now), mark it for later.

- Right-click a finished or Open chat in the sidebar and pick **Mark for Later**. It stops counting
  in the badge, the status bar and the tray, and no longer colours its project's folder. It stays
  listed with a grey clock and "later" in its row; grouped by state it moves to a **Later** group
  after Working.
- The mark outlasts a VS Code restart: the chat comes back under **Later**.
- It ends by itself as soon as the chat writes something new: your next message, or a reply it
  sends on its own. **Remove from Later** (right-click) ends it by hand.
- A chat waiting on a permission or a question always counts and can't be marked. Neither can a
  parked project's finished chat ([Project status](#project-status)): it isn't counted anyway.
- The marks are kept in `~/.claude/session-status/.later`, so every window and the tray show them
  at once. The mark of a chat you closed is dropped after 30 days.

## Mark as your turn

After a restart a chat that was your turn usually counts again by itself
([After a VS Code restart](#after-a-vs-code-restart)). Some come back as "Open" and aren't counted:
one closed before you installed the current hook, or one whose tab you didn't click for a week.
When you know such a chat needs you, mark it as your turn.

- Right-click an Open chat in the sidebar and pick **Mark as Your Turn**. It moves to Done, with
  "Marked as your turn" in its row, and counts in the badge, the status bar and the tray.
- It stays your turn until the chat does something new (your next message), also across a VS Code
  restart. **Remove Your Turn** (right-click) makes it Open again.
- It works by writing the chat's status file the way the hook does. That happens only when the chat
  has none, so the click never replaces what the hook wrote; if it has one, you're told so and
  nothing changes. Remove Your Turn deletes only the file the click wrote.
- A parked project's Open chats ([Project status](#project-status)) can't be marked: they wouldn't
  be counted anyway.

## Project status

Note that a project is parked, e.g. "On hold" or "Come back later", and keep it listed after its
window closes.

- Right-click a project header (or, grouped by state, a session) and pick **Set Project Status…**:
  **On hold** (orange), **Come back later** (blue), **Waiting on someone** (yellow), **Blocked**
  (red), **Someday** (purple), **Finished** (green), or **Type your own…** (any text, e.g. "Come
  back later: the login bug"). It shows after the project's name: `PeacefreeWeb · On hold`. For a
  project with no chat open, run **Session Inbox: Set Status of This Project…** from the Command
  Palette in its window.
- A preset colours the name and status in its colour, replacing the colour the project had. Your
  own text, or picking the current status again, keeps the colour the project has (a preset set
  before presets had colours gets its colour when you pick it again).
- **Set Status Color…** (right-click) changes the colour of the name and status: red, orange,
  yellow, green, blue, purple, magenta, cyan or grey, or "No color". These follow your colour
  theme; another [theme colour](https://code.visualstudio.com/api/references/theme-color) id can
  be typed as `"statusColor"` in settings.json. VS Code can't use a hex code here. The icon keeps
  the colour of its state; the text colour is VS Code's file decoration colour, so it's off if you
  turned off `explorer.decorations.colors`.
- A project with a status is parked: its finished chats aren't counted in the badge, the status
  bar or the tray, and grouped by state they move to a **Parked** group. A chat that waits on a
  permission or a question still counts.
- When no chat of the project runs, it stays listed as **Closed**: grouped by project, its header
  (with its focus row) and a **Closed** row; grouped by state, a **Closed** group at the end. Not
  counted in the badge. Click **Closed**, or the project's name, to open its folder in a window of
  its own; the arrow in front of the name folds it. (The name of a project with a chat running
  folds it, as before.)
- **Clear Project Status** (right-click) removes the status and its colour; a closed project then
  leaves the list. A status stays until you clear it.
- Stored in `sessionInbox.projects` with the folder it was set from (`"status"`, `"folder"`,
  `"statusColor"`), so every window shows it at once.

## Clicking a session

- Brings up the VS Code window that has the session's project folder open, or opens the folder in
  a new window if none has.
- Shows that chat's own Claude tab, not whichever Claude tab was last active.
- A session whose folder no longer exists (a removed worktree) shows "Folder not found" instead of
  opening it.
- Clicking a popup from your own `notify.ps1` can do the same (see
  [Your own popup hook](#your-own-popup-hook)).

## Search

The magnifier in the Sessions view's title bar (or **Session Inbox: Search Sessions…** in the
Command Palette) opens a list of every chat and every project, folded and closed ones included.

- A chat shows its project, its state (the sidebar's group names: Waiting, Done, Working, Later,
  Open, Parked), worktree and age, and its last message on a second line. Chats have no title of
  their own.
- A project shows "Project" and its counts, or "Closed project" for a project with a status and no
  chat running. A project's status follows its name, as in the sidebar.
- Typing matches the name, the state and the message, so `done` lists the chats that are your turn
  and a word from a message finds the chat that said it.
- Before you type, chats come first in the sidebar's state order, then projects in your project
  order.
- Picking a chat does what clicking its row does (see [Clicking a session](#clicking-a-session)).
  Picking a project brings up its window without choosing a tab; a closed project opens its saved
  folder.
- The list is made when it opens and doesn't change while it's open.
- There's no default shortcut. To add one, bind `sessionInbox.search` in Keyboard Shortcuts.

To filter the tree itself, use VS Code's own find: click the empty space below the last row,
press `Ctrl+Alt+F` and click the funnel icon. It matches the row text only, so it works best
grouped by state; grouped by project, a project's name shows its header but hides its chats.

## Reminders

- A session still waiting on a permission prompt or a question after 10 minutes gets its
  `notify.ps1` popup once more ("Still waiting (12 min): …").
- The setting `sessionInbox.renotifyMinutes` changes the minutes; `0` turns reminders off.
- The reminder is sent only by a window that has the chat's folder open and isn't in front, and can
  come up to ~30 s late.
- Needs a desktop-popup hook of your own (see
  [Your own popup hook](#your-own-popup-hook)). Without one, the first reminder that can't
  be sent says so once per window, with a **Turn Off Reminders** button.

## Tray icon (optional)

Off by default: turn on the setting `sessionInbox.trayIcon`.

- A Windows tray icon next to the clock shows the same count, also when no VS Code window is in
  front, in the sidebar's colours: yellow if any session is waiting, green if only finished
  replies are, grey when all clear. Hover for a summary.
- Chats marked for later and a parked project's finished chats aren't counted or listed.
- Click it for the list of sessions that need you (dark when Windows apps are set to dark), each
  with the sidebar's state icon and its project's icon. One opens its window and tab like a sidebar
  click (this needs VS Code's `code` command on PATH).
- It closes when the VS Code that started it quits, when the setting is turned off, or with
  **Exit** in its menu. After Exit it comes back when a VS Code window starts or the setting is
  turned off and on.
- Turn the setting off before uninstalling; otherwise the icon stays until VS Code quits.

## What Install Hooks does

- Copies the status-writer (bundled in the extension from `hooks/session-status.ps1`) into
  `~/.claude/hooks/` and adds it to `PermissionRequest`, `Stop`, `UserPromptSubmit`, `PostToolUse`
  and `SessionEnd` in `~/.claude/settings.json`, next to any hooks already there.
- Never changes other hooks or settings, and refuses a `settings.json` that isn't valid JSON.
- Saves the original once as `settings.json.before-session-inbox`, and backs up a replaced hook to
  `~/.claude/hooks/backups/`.
- At startup the extension warns when the hook is missing, differs from its own copy, or isn't in
  `settings.json` ("Install Hooks" / "Don't ask again", the latter until the bundled hook changes).

## Your own popup hook

Session Inbox doesn't ship a desktop-popup hook. Reminders, and clicking a popup to show its chat,
work with one of your own at `~/.claude/hooks/notify.ps1` (a Windows PowerShell script; the author
uses a personal one that isn't in this repo). What it needs to handle:

- **Reminders:** the extension starts it as
  `powershell.exe -NoProfile -ExecutionPolicy Bypass -File ~/.claude/hooks/notify.ps1`, with
  `CLAUDE_PROJECT_DIR` set to the chat's project folder and this JSON on stdin (UTF-8):
  `{"hook_event_name":"SessionInboxReminder","session_id":"…","cwd":"<project folder>","message":"Still waiting (12 min): …"}`.
  Show `message` in a popup. Details: [docs/research/hooks.md](research/hooks.md), "Re-notify".
- **Click shows the chat's tab (optional):** on a click, write
  `~/.claude/session-status/.reveal` as UTF-8 without BOM:
  `{"session_id":"…","project_dir":"<project folder>","at":<milliseconds since 1970>}`. The window
  that has that folder open shows the chat's own Claude tab if `at` is at most 15 s old. Details:
  [docs/research/hooks.md](research/hooks.md), "Popup click shows the chat's own tab".
