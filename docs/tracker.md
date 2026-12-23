# Tracker: this project's rules for issues

The to-dos are GitHub issues on a Projects board (title and number: the Tracker line in CLAUDE.md; address: docs/local.md). How the board, the statuses, the script and the closing lines work, for every project: `~/.agents/skills/build-issue/github-tracker.md`. Here is only what this project adds. Why it moved here: docs/decisions.md, 2026-12-23.

## Numbers
- #N = To do N, also for everything finished before 2026-12-23. Numbers are permanent; gaps are normal.
- The full text of a to-do finished before the move is docs/archive/NN-name.md; its closed issue only points there. To dos 1 to 4 and 6 to 14 are older than docs/archive: their issues say where git history has the text.
- docs/archive also holds the copies of To dos 49 and 51 from the move ("Moved to issue #N" in the first line): the issue is the current text. "docs/todo/NN-name.md" in older text is now docs/archive/NN-name.md.

## Order
- **Todo:** what bugs the user or what they want soon, in the user's order, at most 5 (a 6th: ask which one drops back to Backlog). The next build is the first card there.
- **Backlog:** everything else, unordered.

## Labels
- `on-hold`: waits for a condition the body names. `research-first`: needs research before a plan. `someday`: only if the user asks; don't propose it. `steps`: has step sub-issues. No area labels.
- Milestone "Public release": what only this project needs before a release (/release adds the standard items). It doesn't exist yet: create it with the first such issue.

## Writing an issue
**The repo is public: everyone can read the issues and their comments** (the board is private). No personal paths, real names or anything else on the "Never in tracked files" list in CLAUDE.md, also not in logs and screenshots.

The sections of .github/ISSUE_TEMPLATE/todo.md, so that a one-line message can start the build:
- Title: the goal in the user's words. Size, Model and Status are board fields.
- Problem / Goal: what is wrong or wanted, with an example. For a bug or research issue, also what the user has seen (it exists, where, what works) and what is already ruled out. Quote the user.
- Another repo's issue numbers go in code marks (`#35`), or GitHub links them to ours. The same for package names with an @ (`@vscode/vsce`), or GitHub links and notifies that account.
