## Where we are
- Now: To do 37: fixes from to-do 35's code review
- Next: Release 0.3.0 (waits for to-do 37)
- Updated: 2026-12-03

## To do
Next number: 38. Numbers are permanent: never renumber or reuse one; to move a to-do, move its line.

### Now
- To do 37: Fixes from to-do 35's code review (small; user 2026-12-03):
  docs/todo/37-review-fixes-35.md

### Bugs me
(none)

### Someday
- To do 36: Mark an Open chat as your turn (medium; user 2026-12-02):
  docs/todo/36-mark-open-your-turn.md
- To do 34: A GUI test whose VS Code won't close fails in seconds instead of hanging (small; user
  2026-12-02): docs/todo/34-gui-test-close-limit.md

## Before a public release — done
First public release: 0.1.0 on 2026-11-03 (tag `v0.1.0` on the GitHub release page). What was
done: to-dos #20–#25 (docs/archive/) and docs/decisions.md; the license is MIT. Later versions:
CHANGELOG.md. Release steps: docs/research/distribution.md, "Release steps (each version)".

## Later, only if the user asks
- VS Code Marketplace too (from to-do #25): create the `session-inbox` publisher, add a 128×128
  PNG `"icon"`, package with `--target win32-x64` and `win32-arm64` (Windows only), and upload by
  hand on the publisher page or set up GitHub Actions Trusted Publishing (Azure DevOps global
  tokens retire 2026-12-01). Open VSX (VSCodium, Cursor) would be a similar step. See
  docs/research/distribution.md.
- Cross-machine sync of session status.
- Editors other than VS Code.
- Claude-desktop-app / CLI sessions (currently VS-Code-extension sessions only).
- History / analytics of past waits.
- List dormant Claude tabs too (from to-do #14): after a VS Code restart only the visible tab
  per window starts a chat process; the others have no `<pid>.json` until shown. Would need each
  window to publish `window.tabGroups` (title only, no session id) to a shared file. See
  docs/research/hooks.md, "Not every restored tab gets a process".
- "Talking" popup picture (from to-do #11): a 2-3 frame GIF (mouth open/closed) played a few
  seconds, then held on one frame. Needs the frames drawn first; see docs/research/hooks.md,
  "Character picture in the popup".
- Custom colour for a project header (from to-do #12): rejected for now because it hides the state
  colour (see docs/decisions.md 2026-11-02); would be a `color` field next to `icon` in
  `sessionInbox.projects`.
- Projects overview (from to-do #18): a webview panel in the extension with Now/Next for every
  project that has a `focus` file, running or not. Try it after #18 has been used for a while.
  A standalone app was rejected for this (docs/decisions.md 2026-11-03).
  To-do #28 added a smaller piece: a hand-set status, closed projects kept as "Closed" rows.

## Writing a to-do
Template:

- **Number:** the "Next number" (then raise that line by one). The line goes under Someday, unless
  the user says it bugs them or wants it soon: then under Bugs me where the user says (at most 5
  there, so ask which one drops back to Someday), and "Next:" and "Updated:" in "Where we are"
  change with it.
- **Title** with size (small / medium / large) and the goal in the user's words.
- **Problem / Goal:** what is wrong or wanted, with an example. For a bug or research to-do, also
  what the user has seen (it exists, where, what works) and what is already ruled out.
- **Read first:** files and functions to look at, outside references.
- **Approach:** the suggested design, what to reuse.
- **Ask the user:** open questions, each with a suggested answer.
- **Test:** what Claude checks, and what the user tests by hand.

Every to-do is its own file from the start, docs/todo/NN-name.md (two-digit number, short name),
starting "# To do N: title (size)" and holding the template's parts (later also its Progress list).
The list holds one line per to-do and nothing more, so it stays a quick overview:
`- To do N: title (size; user YYYY-MM-DD): docs/todo/NN-name.md`. When a to-do is finished,
finish-step moves its file unchanged to docs/archive/.
