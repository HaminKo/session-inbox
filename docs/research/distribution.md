# Distribution: VS Code Marketplace or a `.vsix` on a GitHub release

For to-do #25 (docs/archive/25-distribution.md). Started 2026-11-03.
Decision: a `.vsix` on a GitHub release, `repository` set (docs/decisions.md 2026-11-03).

## VS Code Marketplace (read in the docs, 2026-11-03)
Source: https://code.visualstudio.com/api/working-with-extensions/publishing-extension (page dated
2026-10-28).
- Publisher: created at https://marketplace.visualstudio.com/manage with a Microsoft account. ID
  (in extension URLs, can't be changed) and display Name (shown next to every extension) are public.
- Publishing from the command line (`vsce publish`) used an Azure DevOps personal access token
  (scope Marketplace (Manage)). **Global PATs are retired on 2026-12-01.** What remains: upload the
  `.vsix` by hand on the publisher page, or GitHub Actions "Trusted Publishing" (OIDC,
  `vsce publish --oidc`, a policy set up on the publisher first), or Azure Pipelines with Entra ID.
- Icon: `"icon"` in `package.json` must be a PNG of at least 128×128, not an SVG. (The activity
  bar's `media/inbox.svg` is a different thing and is allowed.)
- Images in README.md / CHANGELOG.md must be https URLs and not SVG (except trusted badges).
- Platform-specific packages: `vsce publish --target win32-x64 win32-arm64`. A package without a
  target is the fallback for every platform, so the Windows-only extension would be offered on
  macOS and Linux too unless it is published with Windows targets only.
- Verified-publisher badge: needs an owned domain and 6 months of history; not relevant now.
- Gain over a GitHub release: found by search in VS Code, one-click install, automatic updates.

## `.vsix` on a GitHub release (known; no research needed)
- `gh release create v0.1.0 extension/session-inbox-0.1.0.vsix --title ... --notes ...` uploads
  the file; users install it with `code --install-extension` or "Install from VSIX…".
- No account beyond GitHub, no icon needed, nothing new public. No automatic updates: a user
  re-downloads each version.
- A plain `.vsix` (no `--target`) installs on any platform; README.md already says Windows only.

## Release steps (each version)
First done for 0.1.0 on 2026-11-03 (release published 2026-11-04 03:12 UTC, the evening of the 3rd
local time; tag `v0.1.0`, one asset `session-inbox-0.1.0.vsix`; measured with `gh release view`).
Before it: to-dos #20 to #25 (docs/archive/); the license is MIT.
Last: 0.8.0, published 2026-12-20 with the global `/release` skill, which follows these steps.
1. CHANGELOG.md: the lines under `## [Unreleased]` become `## [x.y.z] - YYYY-MM-DD` (release day);
   add `[x.y.z]: …/releases/tag/vx.y.z` at the bottom and change `[Unreleased]` to compare from
   `vx.y.z`.
2. `"version"` in `extension/package.json` (and `package-lock.json`, via
   `npm version x.y.z --no-git-tag-version` in `extension/`) to the same number. README.md
   "Install and run" names no version since to-do #44 (its install line asks GitHub for the latest
   release), so it needs no change.
3. `npm run package` in `extension/`, with nothing else uncommitted (the `.vsix` is built from the
   files on disk). Check it before committing: it is a zip; `extension.vsixmanifest` (`Identity
   Version`), `extension/package.json` and `extension/changelog.md` show the new version, and
   `extension/dist/session-status.ps1` equals `hooks/session-status.ps1` and
   `extension/dist/session-tray.ps1` equals `tray/session-tray.ps1`. Then the checks in
   CLAUDE.md "Build specifics".
4. Commit (`Release x.y.z`) and push; tag `vx.y.z` (a plain tag, as `v0.1.0`) on that commit and
   push the tag; `gh release create` with the `.vsix` and a notes file (copy-ready commands in
   docs/local.md). Notes: "Windows only.", then "run Install Hooks again" when the hook changed,
   the install line (README.md's one-line command, "or download the `.vsix` below and use
   Extensions view → `…` → Install from VSIX…"), then the version's CHANGELOG section.
5. Check: run README.md's install line; the Extensions view shows the new version.

## One-line install command (to-do #44, measured 2026-12-07)
README.md "Install and run" step 1 is one PowerShell line: it asks
`api.github.com/repos/<owner>/session-inbox/releases/latest` for the latest release, takes the
asset whose name ends in `.vsix` (not `assets[0]`, so a later extra asset can't break it),
downloads it to `$env:TEMP\session-inbox.vsix` and runs `code --install-extension` on it.
- Measured in Windows PowerShell 5.1.26100 (`powershell.exe -NoProfile`), with `code` pointed at a
  temp `--extensions-dir`: a fresh install gave 0.5.0; with 0.4.0 installed first, the same line
  updated it to 0.5.0 (the old folder stays until VS Code cleans it up); the same version again
  reports "successfully installed", exit 0. The download equals `gh release download v0.5.0`
  (same SHA-256). The user then ran it in a VS Code terminal: the real install went from 0.4.0 to
  0.5.0.
- 0.5.0's release notes were changed to this line after release (`gh release edit`, 2026-12-07);
  older releases keep the old "Download … and run `code --install-extension …`" line.
- Pitfall seen: the old `code --install-extension session-inbox-x.y.z.vsix` fails with `ENOENT`
  when the file isn't in the terminal's current folder; README on GitHub showed that old line until
  the to-do #44 commit was pushed.
- VS Code's own CLI prints a Node `DEP0169` `url.parse()` deprecation warning; harmless, not ours.
- `-UseBasicParsing` keeps 5.1's `Invoke-WebRequest` off the Internet Explorer engine; PowerShell
  7 accepts and ignores it. PowerShell 7 isn't installed on the dev machine, so not run there.
- Unauthenticated GitHub API: 60 requests an hour per address (documented limit), plenty.
- One line on purpose: a multi-line paste into a VS Code terminal can bring up a paste warning.
- Not chosen: a second release asset with a fixed name for `/releases/latest/download/<file>`
  (a second upload at every release).

## Open VSX (note only)
Registry used by VSCodium, Cursor and similar editors; needs an Eclipse account and its publisher
agreement, published with `ovsx`. Not looked into further.

## `repository` field and links in the `.vsix` (measured: read in `@vscode/vsce` 4.1.0, `out/package.js`)
- vsce guesses the base URLs from `repository` (string or `.url`):
  `https://github.com/<owner>/<repo>/blob/HEAD` for links and `.../raw/HEAD` for images.
  `repository.directory` is **ignored**, so relative links in `extension/README.md` are resolved
  against the repo root, not `extension/` (`../docs/images/x.png` would break).
- `--baseContentUrl` / `--baseImagesUrl` override the guess; `--githubBranch` replaces `HEAD`.
- Absolute https links need no repository at all.
- Without a repository or base URLs, any relative link or image stops `vsce package` (the
  "Couldn't detect the repository" error), which is why `extension/README.md` had none before.
- Packaged with `repository` set (2026-11-03): `LICENSE` in `extension/README.md` became
  `…/blob/HEAD/LICENSE` (the root file); the manifest's Source / Issues / Learn links come from
  `repository` (vsce adds `.git` to the URL; GitHub redirects that to the repo page). The two
  `…/raw/HEAD/docs/images/*.png` URLs answered 200 `image/png`.
- With a GitHub `repository`, vsce turns `#12` in README/CHANGELOG into issue links; neither file
  has one.

## The GitHub login in the repo URL (measured 2026-11-03)
- The public commits are linked to the personal account (GitHub API `commits/<sha>`: `author` and
  `committer` are set), so the repo's front page shows that account next to the latest commit
  wherever the repo lives. Moving the repo to an organization would take the login out of URLs but
  not off the page, unless the commit email changes (rejected in to-do #20, docs/decisions.md).
- The organization name `session-inbox` was free (`api.github.com/users/session-inbox`: 404).
