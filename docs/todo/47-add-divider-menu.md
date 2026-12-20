# To do 47: Add Divider in the sidebar's … menu (small)

Model: Sonnet (a routine command next to existing ones)

User, 2026-12-20: "add a search for items and a divider that you can insert to better sort items".
The search half is to-do #46.

## Problem / Goal
Dividers exist since to-do #42, but the only way to add one is right-clicking a project header
(**Add Divider Above…**), which the user didn't find. Goal: an **Add Divider…** item in the
sidebar's **…** menu, shown when grouped by project, that asks for the text and adds the divider at
the bottom of the list. From there it is dragged into place like any divider.

## Read first
- `extension/src/dividers.ts`: `addDivider` (asks the text with `askText`, then saves).
- `extension/src/projectOrder.ts`: `withDivider` (inserts above a project) and `fullOrder` (the
  whole order shown, saved so the list doesn't shift).
- `extension/package.json`: `menus` → `view/title` (`resetProjectOrder` sits in group `1_order`
  with `when` `sessionInbox.groupBy == project`) and `commandPalette` (`addDivider` is hidden there).
- `extension/src/extension.ts` line ~33: the command registrations.
- docs/guide.md "Dividers"; docs/decisions.md, to-do #42's entry.

## Approach
- A new command `sessionInbox.addDividerAtEnd`, title **Add Divider…**, in `view/title` group
  `1_order` next to **Reset Project Order and Dividers**, `when` grouped by project. Hidden from
  the Command Palette like the other row commands, or shown there too (Ask 2).
- A `withDivider`-like helper in `projectOrder.ts` that appends `{ divider: text }` after the full
  shown order (so unlisted projects get saved in their current place first), with a unit test.
- The right-click **Add Divider Above…** stays as it is.
- Docs: docs/guide.md "Dividers" names both ways; README.md only if its Features line names the
  right-click; a CHANGELOG line.

## Ask the user
1. Where does the new divider go? Suggested: at the bottom, then dragged into place.
2. In the Command Palette too? Suggested: yes, it needs no row (works whenever grouped by project;
   grouped by state it switches nothing and says dividers show only grouped by project).

## Test
- Claude: lint, compile, `npx tsc --noEmit`, `npm test` (the new helper); a GUI step: open the
  **…** menu, Add Divider…, type a text, check a divider row is last.
- User: grouped by project, **…** → **Add Divider…**, type `Work`, then drag it above a project.
