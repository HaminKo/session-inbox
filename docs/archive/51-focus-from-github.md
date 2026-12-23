Moved to issue #51 on 2026-12-23; this copy is no longer updated.

# To do 51: "Where a project stands" row from GitHub, for projects whose to-dos live in GitHub Issues (medium)

Model: Opus (design still open: where the status comes from, sign-in, how often to ask GitHub)

User, 2026-12-21: "add a todo to session inbox", after one of the user's projects planned to move its to-dos from docs/todo.md to GitHub Issues and a GitHub Projects board. Only if the user misses the row once that project has no docs/todo.md.

## Problem / Goal
The "Where a project stands" row (focus.ts) reads the `## Where we are` section of a markdown file (default docs/todo.md). A project that moves its to-dos to GitHub Issues has no such file, so its row disappears ("a project without that file or section simply shows no row", docs/guide.md). Goal: such a project can name a GitHub source instead, and the row shows what is being built now and what comes next, read from GitHub.
Example: a project whose board has the columns Backlog / Todo / In progress / In review / Done. Its row would show "Now: To do 203 (status panel width)" from the In progress cards, with Next from the Todo column in order.

## Read first
- extension/src/focus.ts: Focus, parseFocus (the row's data and how it is read now).
- extension/src/projectLook.ts: defaultFocus and the focus setting (`sessionInbox.projects` -> `focus`).
- docs/guide.md "Where a project stands"; docs/decisions.md 2026-11-03 (the default focus file).
- GitHub (public preview, read 2026-12-21): issue statuses (Backlog, Todo, In progress, In review, Done, Not planned, Duplicate, Draft), REST `status` on issues, optional two-way sync with a Projects board's Status field: https://docs.github.com/en/issues/tracking-your-work-with-issues/learning-about-issues/about-issue-statuses and the changelogs of 2026-11-23, 2026-12-10, 2026-12-21 on github.blog/changelog.
- GitHub Projects (v2): the GraphQL API (projectV2 items and their Status field), or `gh project item-list --format json` (needs the `project` scope).

## Approach
Suggested: a new form of the setting, for example `"focus": {"github": "OWNER/REPO"}` (or a project board's URL), next to today's file path.
- Source: prefer issue statuses (one REST call: open issues with status In progress, then Todo; the To do number is the issue number). Fall back to the Projects board's Status field (GraphQL) if the project doesn't sync statuses.
- Sign-in: reuse the user's gh login by running `gh api` (no token stored by the extension), or VS Code's built-in GitHub authentication. Never read gh's token file.
- How often: not every 30 s like the file (GitHub rate limits); suggested every 5 minutes and when the sidebar opens, with the last answer cached; shown as stale with its time when GitHub can't be reached.
- The row's text keeps today's form (Now / Next / Updated), so the hover and the 14-day stale note stay.

## Ask the user
1. Source: issue statuses, the Projects board, or both [suggested: issue statuses if the project syncs them, else the board].
2. Sign-in: gh (signed in) or VS Code's GitHub sign-in [suggested: gh, which the user already has].
3. How often to ask GitHub [suggested: every 5 minutes and when the sidebar opens].

## Test
- Unit tests: turning a GitHub answer (saved JSON) into a Focus, for issue statuses and for a board; no network.
- By hand: a project set to its GitHub source shows the row; moving a card on the board shows up within the polling time; with the network off the row stays, marked stale.
