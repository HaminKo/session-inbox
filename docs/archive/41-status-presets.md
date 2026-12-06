# To do 41: more preset project statuses, each with its own colour (small)

User, 2026-12-06: "I also want to expand the list of project statusese available by default and
add a color to them."

## Problem / Goal
**Set Project Status…** offers two presets, "On hold" and "Come back later" (`statusChoices`),
with no colour: a colour is a second step, **Set Status Color…**, per project. The user wants more
presets, each with a colour of its own. Example: pick "Blocked" and the project's name and status
turn red at once.

Every status means the same today: the project is parked (its done chats aren't counted;
docs/decisions.md 2026-11-14). A preset such as "Active" or "In progress" would park a project that
is being worked on: see Ask 2.

This revises docs/decisions.md 2026-11-11, which rejected "colours fixed per preset (the user wants
to pick)" and "a fixed list of statuses". The suggested approach keeps both open: any text can
still be typed, and the colour can still be changed per project.

## Read first
- `extension/src/projectLook.ts`: `statusChoices` (~122), `statusColorChoices`, `withStatus`,
  `withStatusColor`, `projectStatusColor`.
- `extension/src/projectStatus.ts`: `pickStatus`, `saveStatus`, `pickProjectStatusColor`.
- `extension/src/sidebar.ts`: `statusColor` (~349) and the file decoration that draws it.
- docs/decisions.md 2026-11-11 (to-do #28 A) and 2026-11-14 (#28 B, parked).
- docs/guide.md "Project status"; the README Features line "Project status".
- Tests that name the presets: `test/gui/sidebar.gui.ts` (~341, picks "On hold" and checks the
  saved setting), `test/gui/open.gui.ts`, `test/gui/screenshots.ts`.

## Approach
- `statusChoices` becomes a list of `{ status, color }`, colours from `statusColorChoices`.
- The pick shows each preset's colour name as its description ("Blocked", "red"); a QuickPick
  can't show colour swatches (docs/decisions.md 2026-11-11).
- Picking a preset saves its colour with it (`statusColor`), so the colour is a normal saved
  colour: **Set Status Color…** changes it afterwards, "No color" removes it, and the tray and the
  rest of the code need no change. "Type your own…" keeps the colour the project has.
- Rejected for now: working the colour out when drawing (no colour saved, matched by the status
  text): then "No color" on a preset would need a saved "none".

## Ask the user
1. Which presets and colours? Suggested, all meaning "parked": On hold (orange), Come back later
   (blue), Blocked (red), Waiting on someone (yellow), Finished (green), Someday (purple).
2. Should some statuses not park the project (labels only, e.g. "In progress")? Suggested: no,
   every status still parks. A status that doesn't park needs a second kind of status (and a typed
   one can't say which kind); the presets above are all parked kinds.
3. Picking a preset on a project that already has a colour: replace it? Suggested: yes, the
   preset's colour wins (it's what you just picked); **Set Status Color…** changes it afterwards.
4. Your own presets as a setting (e.g. `sessionInbox.statusPresets`)? Suggested: not now; a longer
   built-in list first, the setting goes under Later if wanted.

## Test
- Claude: unit tests for the presets and the save (a preset saves its colour, your own text keeps
  the colour). GUI test: the "On hold" step in `sidebar.gui.ts` now also expects `statusColor`,
  and checks the label's colour; `npm run test:gui`; a sidebar screenshot.
- User: in the installed `.vsix`, pick one of the new presets on a real project and see its colour.
