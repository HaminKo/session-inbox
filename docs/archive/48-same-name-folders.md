# To do 48: worktrees with a same-named folder show as separate projects (medium)

Model: Opus (open design: which features follow the name, which the folder)

User, 2026-12-20: "my starcraft survivors window has 2 worktrees but the items in there all go under
one tree stack - I want them separated so I can easily tell them apart".

## Problem / Goal
The sidebar names a project by the last part of the chat's start folder. When a window opens a
subfolder of a repo, every worktree of that repo has a folder of the same name, so their chats merge
into one project and their rows read the same. Measured in the real status folder (2026-12-20):

- `…/sc4j-scr-maps/maps/starcraft-survivors`
- `…/sc4j-scr-maps-lane-1/maps/starcraft-survivors`
- `…/sc4j-scr-maps-lane-2/maps/starcraft-survivors`

All three are `folder = starcraft-survivors`. The hook doesn't mark them `worktree` either: it looks
for `.git` in the start folder, and here `.git` is at the repo root, two levels up.

Goal: when two different start folders share a name, each gets its own project, labelled with the
first parent folder that differs: `starcraft-survivors · sc4j-scr-maps-lane-1`. Names that are
unique look exactly as today.

## Read first
- `extension/src/sessionList.ts`: `sessionLabel`, `sessionFolder`, `groupByProject` (the key),
  `rowOrder`, `closedProjects` / `parkedTest`, `groupFolder`.
- `extension/src/sidebar.ts` ~376-393 and ~508 (row labels, decorations, a node's name for commands).
- `extension/src/search.ts` (pick-list labels).
- `extension/src/projectOrder.ts` (drag order by name), `projectLook.ts` / `projectStatus.ts`
  (settings by name).
- `extension/src/tray.ts`, `tray/session-tray.ps1` `Session-Label` (the tray copies the label rule).
- docs/decisions.md 2026-11-01 "To-do #8 groups by project" (rejected "worktrees under their main
  repo").

## Approach
- One function makes the display names for a set of statuses: group by the start folder
  (`sessionFolder`, slashes and case normalised, as `reveal.ts` does); where two folders share a
  leaf, compare their paths from the end and add the first part that differs, after ` · `.
- The project group key becomes the normalised folder for such clashes (unique names keep the
  name as key, so open/folded state and `project:<label>` ids don't change for everyone else).
- Settings keyed by name (`projectOrder`, `sessionInbox.projects` icon, status, focus) match on the
  plain folder name, so they apply to every copy (user, 2026-12-20). Drag of one copy moves the
  name, so all copies move together.
- Rows grouped by state, the search list and (if it shows project names) the tray use the same
  display name.
- No hook change: `project_dir` already holds the full path.

## Ask the user
- Tray menu: give it the same names? Suggested: yes, if its rows show the project name; the tray's
  label rule is kept equal to the extension's by `test/unit/tray.test.ts`.
- Closed projects (hand-set status, no chat running): they are saved with one `folder`, so they
  stay one entry under the plain name. Suggested: leave as is.

## Test
- Unit: two statuses with `…/a/maps/x` and `…/a-lane-1/maps/x` give two groups,
  `x · a` and `x · a-lane-1`; a unique name is unchanged; the same folder with different slashes or
  case is one group; an order entry `x` places both copies.
- GUI test: a step with two same-named folders shows two project headers.
- User: open two worktree windows of the same repo subfolder, see two headers with different names.
