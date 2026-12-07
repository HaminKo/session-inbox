# To do 44: one-line install and update command (small)

User, 2026-12-07: "is there an easier install process". Of the options (a one-line command, the VS
Code Marketplace, an update check in the extension) the user chose the one-line command now; the
Marketplace stays under Later ("go with your suggestions").

## Problem / Goal
Installing today: open the release page, download `session-inbox-x.y.z.vsix` (the name changes
each version), run `code --install-extension session-inbox-x.y.z.vsix`. An update repeats all of
that by hand: a `.vsix` never updates itself. Install Hooks is already one click (a startup warning
with an **Install Hooks** button, `extension/src/extension.ts`, around line 162), so the friction
is the download.

Goal: one copy-paste PowerShell line in README.md "Install and run" that downloads the latest
release's `.vsix` and installs it; the same line is the update. A first draft (not run yet; the
owner is the one in README's "latest release" link):

```powershell
$u = (irm https://api.github.com/repos/<owner>/session-inbox/releases/latest).assets[0].browser_download_url; iwr $u -OutFile "$env:TEMP\session-inbox.vsix"; code --install-extension "$env:TEMP\session-inbox.vsix"
```

## Read first
- README.md "Install and run", step 1. The heading stays (the released `extension/README.md` links
  to its anchor; CLAUDE.md Decisions).
- CLAUDE.md "Never in tracked files" and docs/decisions.md 2026-11-03: the repo URL (which holds
  the GitHub login) is allowed only where a link to the repo is needed. The API URL is one.
- docs/research/distribution.md: "`.vsix` on a GitHub release" and "Release steps (each
  version)", step 4 (the release notes have an install line).
- docs/guide.md "What Install Hooks does", if the guide gets the details.

## Approach
- Ask the API for the latest release and pick the asset whose name ends in `.vsix`, not
  `assets[0]` (a later release could carry another file). `/releases/latest/download/<file>`
  needs a file name without the version, so a second asset at every release; not chosen, so the
  release steps stay as they are.
- Windows PowerShell 5.1 points to check (estimated, not measured): `Invoke-WebRequest` may need
  `-UseBasicParsing` where the Internet Explorer engine is gone (Windows 11); TLS 1.2 on older
  Windows 10; the unauthenticated API limit (60 requests an hour per address) is plenty.
- `code` must be on PATH (the VS Code installer adds it by default); keep "Extensions view → … →
  Install from VSIX…" as the other way.
- README: the line plus one sentence ("run it again to update"); anything longer goes in
  docs/guide.md. No CHANGELOG line: the extension doesn't change (as for earlier README-only
  changes).
- docs/decisions.md: one entry (the one-liner now, the Marketplace still Later, and why).

## Ask the user
- Put the command in the release notes too (release steps, step 4)? Suggested: yes, in place of
  "Download … and run `code --install-extension …`".
- Keep the manual download in README? Suggested: yes, as the other way, in one sentence.
- The command puts the repo URL in README.md once more. Suggested: allowed (it is a link to the
  repo); add "README install command" to the exception in CLAUDE.md "Never in tracked files".

## Test
- Claude: run the exact README line in `powershell.exe -NoProfile` (5.1) and, if installed,
  PowerShell 7. It installs into the real VS Code: harmless while the installed version is the
  latest release ("already installed"); check that first. Also check the downloaded file equals
  the release asset (`gh release download` + `Get-FileHash`).
- User: paste the line into a VS Code terminal; the Extensions view shows the latest version.
