# Session Inbox status-writer hook.
# Wired in ~/.claude/settings.json on UserPromptSubmit, PostToolUse, PermissionRequest, Stop and
# SessionEnd. Reads the hook payload (JSON on stdin) and keeps one status file per session at
# ~/.claude/session-status/<session_id>.json, so the Session Inbox extension can show which sessions
# are still waiting after their one-shot popup is gone. notify.ps1 owns the popups and is never
# touched by this script.
#
# State comes from hook_event_name:
#   PermissionRequest -> waiting   (blocked on a permission prompt or a question)
#   Stop              -> done      (reply finished, your turn)
#   UserPromptSubmit  -> working
#   PostToolUse       -> working
#   SessionEnd        -> kept as done, with `ended`, so it is your turn after a VS Code restart
#                        (VS Code chats only; other runs' files are deleted)
# The inbox counts waiting + done (see docs/decisions.md). On Stop it also writes `background`: the
# number of background tasks still running; the readers show such a `done` as working for a while.
#
# Wired synchronously (not async) so the events stay in order: a late 'working' write must never
# land after 'done' and leave a finished session stuck as working. The body is tiny and does no
# popup / WinForms work, so the only real cost per PostToolUse is powershell.exe startup.
#
# Keep this file ASCII-only: Windows PowerShell 5.1 reads it in the ANSI codepage, so a typed
# special character turns into garbage (same note as notify.ps1).

[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json

$sessionId = $data.session_id
if (-not $sessionId) { exit 0 }  # can't name the file without it

$dir = Join-Path $env:USERPROFILE '.claude\session-status'
$file = Join-Path $dir "$sessionId.json"
$event = $data.hook_event_name

# Writes $status (an ordered hashtable or an object) as this session's status file.
function Save-Status($status) {
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    # Write UTF-8 with no BOM (a BOM would break the extension's JSON.parse), to a temp file first and
    # then swap it in, so a reader never sees a half-written file. File.Replace swaps in one step;
    # Move-Item -Force would delete the old file first, leaving a moment with no file at all.
    # The .tmp name doesn't end in .json, so a reader watching *.json ignores it.
    $tmp = "$file.$PID.tmp"
    [System.IO.File]::WriteAllText($tmp, ($status | ConvertTo-Json -Compress), (New-Object System.Text.UTF8Encoding $false))
    # The swap fails while another program has the file open for a moment ("Unable to remove the file to
    # be replaced": 2-6% of swaps in the real folder, and each one worked on a retry 25 ms later,
    # measured 2026-11-11). Stop and PermissionRequest fire once per reply, so a dropped write would
    # stay lost: retry for about a quarter of a second, then give up and leave the old file.
    for ($try = 1; ; $try++) {
        try {
            # [NullString]::Value, not $null: PowerShell passes $null to a .NET string parameter as "", and
            # File.Replace rejects "" as a backup path ("The path is not of a legal form"), measured 2026-11-01.
            if (Test-Path $file) { [System.IO.File]::Replace($tmp, $file, [NullString]::Value) }
            else { [System.IO.File]::Move($tmp, $file) }
            break
        }
        catch {
            if ($try -ge 10) { Remove-Item $tmp -ErrorAction SilentlyContinue; break }
            Start-Sleep -Milliseconds 25
        }
    }
}

# Deletes status files kept by SessionEnd (they have `ended`) over 7 days ago whose chat no longer
# runs: no file in ~/.claude/sessions names its session id. Every closed chat leaves one (about 18
# chats a day, measured 2026-12-02) and the readers read every file. A tab not shown for that long
# after a restart is then "Open" when shown, as before to-do #35. Nothing is deleted when the
# sessions folder is missing or empty, or any file in it can't be read or has no sessionId (Claude
# rewriting it just then), like the extension's readLiveSessions, so a bad reading never loses a chat.
function Remove-OldEnded {
    $limit = (Get-Date).AddDays(-7)
    $old = @(Get-ChildItem -LiteralPath $dir -Filter '*.json' -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $limit })
    if ($old.Count -eq 0) { return }
    $sessions = @(Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.claude\sessions') -Filter '*.json' -ErrorAction SilentlyContinue)
    if ($sessions.Count -eq 0) { return }
    $running = New-Object 'System.Collections.Generic.HashSet[string]'
    try {
        foreach ($s in $sessions) {
            $id = ([System.IO.File]::ReadAllText($s.FullName) | ConvertFrom-Json).sessionId
            if (-not ($id -is [string] -and $id)) { return }
            [void]$running.Add($id)
        }
    }
    catch { return }
    foreach ($f in $old) {
        try {
            $s = [System.IO.File]::ReadAllText($f.FullName) | ConvertFrom-Json
            $id = [string]$s.session_id
            if (-not $s.ended -or -not $id -or $running.Contains($id)) { continue }
            # Not if the chat wrote its status since the listing (restored and prompted just now).
            if ((Get-Item -LiteralPath $f.FullName).LastWriteTime -eq $f.LastWriteTime) {
                Remove-Item -LiteralPath $f.FullName -ErrorAction SilentlyContinue
            }
        }
        catch { }
    }
}

# A message cut to what a list row has room for (140 characters), never between the two halves of
# an emoji.
function Limit-Line([string]$plain) {
    if ($plain.Length -le 140) { return $plain }
    $cut = if ([char]::IsHighSurrogate($plain[138])) { 138 } else { 139 }
    return $plain.Substring(0, $cut) + [char]0x2026
}

# SessionEnd fires when a tab is closed and when VS Code closes every chat (a restart, an update, a
# quit); the hook can't tell which. So the status is kept, as done, with `ended` (the time): after a
# restart the chat's new process has the same session id (docs/research/hooks.md), so the readers
# count it as your turn again, while a closed chat's file stays hidden, as no process runs it. A
# working or waiting chat lost its reply or question with its process, so it waits for you too.
# `timestamp` stays, so the row's time and a Mark for Later (to-do #33) still hold, except for a
# working chat: its timestamp is its last activity, and the row reads it as "your turn since", so it
# gets the end time (a working chat has no active Mark for Later). The next hook write replaces the
# file without `ended`. Deleted as before #35: after /clear (`reason` "clear": that conversation left
# the tab; whether the VS Code extension sends it is not measured), a broken file, and the file of
# any run that isn't a VS Code chat (below). One that can't be read just now (held open) is retried,
# then left as it is.
# Only VS Code chats are kept, as only a restored tab brings a chat back; a `claude -p` run, a terminal
# chat or the desktop app would leave a file for a week that never counts. Hooks get
# CLAUDE_CODE_ENTRYPOINT (`claude-vscode` in VS Code, `sdk-cli` for `claude -p`, measured, see
# docs/research/hooks.md). With none the file is kept: a Claude Code that stopped setting it then
# keeps working as now instead of losing every restored chat.
if ($event -eq 'SessionEnd') {
    $vsCode = -not $env:CLAUDE_CODE_ENTRYPOINT -or $env:CLAUDE_CODE_ENTRYPOINT -eq 'claude-vscode'
    $text = $null
    if (Test-Path $file) {
        for ($try = 1; ; $try++) {
            try { $text = [System.IO.File]::ReadAllText($file); break }
            catch { if ($try -ge 10) { break }; Start-Sleep -Milliseconds 25 }
        }
    }
    if ($null -ne $text) {
        $old = $null
        try { $old = $text | ConvertFrom-Json } catch { }
        if ($vsCode -and $data.reason -ne 'clear' -and $old -and $old.state) {
            $now = (Get-Date).ToString('o')
            if ($old.state -eq 'working') { $old | Add-Member -NotePropertyName timestamp -NotePropertyValue $now -Force }
            if ($old.state -ne 'done') {
                $was = if ($old.message) { Limit-Line "Interrupted: $($old.message)" } else { 'Interrupted while working' }
                $old | Add-Member -NotePropertyName message -NotePropertyValue $was -Force
                $old | Add-Member -NotePropertyName state -NotePropertyValue 'done' -Force
            }
            $old | Add-Member -NotePropertyName ended -NotePropertyValue $now -Force
            Save-Status $old
        }
        else { Remove-Item $file -ErrorAction SilentlyContinue }
    }
    Remove-OldEnded
    exit 0
}

# One Markdown line as plain text. A word-for-word copy of Plain-Line in notify.ps1 (not
# imported: importing it would run its popup); keep the two the same.
function Plain-Line([string]$line) {
    ($line -replace '^\s*(#+|>|[-*]|\d+\.)\s+', '' -replace '!?\[([^\]]+)\]\([^)]*\)', '$1' -replace '\*\*|`', '').Trim()
}

# The message for Stop: only the first meaningful line of the reply (a list row has room for one
# line; the popup shows more), cut by Limit-Line.
function First-Line([string]$text) {
    foreach ($line in ($text -split "`r?`n")) {
        $plain = Plain-Line $line
        if ($plain) { return Limit-Line $plain }
    }
    return ''
}

# How many background tasks (commands, agents, monitors) the chat's transcript shows started and not
# yet ended, so a reply that ends while Claude still waits for one isn't "your turn". A start is a
# tool result beginning with one of the three launch texts, which name the task id; an end is a
# <task-notification> for that task id, or a TaskStop call on it (which writes no notification).
# Read as text with regexes, no JSON parse: a Stop on the largest transcript seen (20.8 MB) took
# 0.1-0.15 s longer than a PostToolUse (docs/research/hooks.md, Stop). Words quoted inside a message
# have escaped quotes (\") and don't match. 0 when the transcript can't be read.
function Background-Count([string]$path) {
    if (-not $path) { return 0 }
    try {
        # Claude may be appending to it: share read, write and delete.
        $stream = [System.IO.File]::Open($path, 'Open', 'Read', 'ReadWrite, Delete')
        try { $text = (New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)).ReadToEnd() }
        finally { $stream.Dispose() }
    }
    catch { return 0 }
    $running = New-Object 'System.Collections.Generic.HashSet[string]'
    # The agent text has a sentence before its id: (?:[^"\\]|\\.)*? stays inside the JSON string.
    $start = '"tool_use_id":"[^"]+","type":"tool_result","content":(?:"|\[\{"type":"text","text":")(?:Command running in background with ID: (\w+)|Monitor started \(task (\w+)|Async agent launched successfully\.(?:[^"\\]|\\.)*?agentId: (\w+))'
    foreach ($m in [regex]::Matches($text, $start)) {
        foreach ($group in 1..3) { if ($m.Groups[$group].Success) { [void]$running.Add($m.Groups[$group].Value) } }
    }
    # \\n: the file holds JSON's escape, a backslash and an n, not a line break. Two regexes, not one
    # with a top-level |: that one took 312 ms instead of 19 on a 20.8 MB transcript (measured).
    $ends = @('<task-notification>\\n<task-id>([^<]+)</task-id>', '"name":"TaskStop","input":\{"task_id":"([^"]+)"')
    foreach ($end in $ends) {
        foreach ($m in [regex]::Matches($text, $end)) { [void]$running.Remove($m.Groups[1].Value) }
    }
    return $running.Count
}

$message = ''
$background = 0
switch ($event) {
    'PermissionRequest' {
        $state = 'waiting'
        # Claude's question dialog (AskUserQuestion) also arrives as a permission request.
        if ($data.tool_name -eq 'AskUserQuestion') {
            $question = if ($data.tool_input.questions) { @($data.tool_input.questions)[0].question } else { $null }
            $message = if ($question) { "Has a question: $question" } else { 'Has a question for you' }
        }
        else { $message = "Needs permission to use $($data.tool_name)" }
    }
    'Stop' {
        $state = 'done'
        $line = First-Line $data.last_assistant_message
        $message = if ($line) { $line } else { 'Finished' }
        $background = Background-Count $data.transcript_path
    }
    default { $state = 'working' }  # UserPromptSubmit, PostToolUse
}

# The folder the chat started in, which is its VS Code window's folder. The payload's cwd follows the
# chat's shell, so after a "cd extension" it names a subfolder (measured 2026-11-01). Claude Code sets
# CLAUDE_PROJECT_DIR for hooks to the start folder (measured in the VS Code extension, 2026-11-01, with
# forward slashes); failing that, the chat's file in ~/.claude/sessions/ keeps the start folder. A word-for-word copy of Project-Dir in notify.ps1; keep the two the same.
function Project-Dir($data) {
    if ($env:CLAUDE_PROJECT_DIR) { return $env:CLAUDE_PROJECT_DIR }
    $sessions = Join-Path $env:USERPROFILE '.claude\sessions'
    if ($data.session_id) {
        foreach ($f in (Get-ChildItem -LiteralPath $sessions -Filter '*.json' -ErrorAction SilentlyContinue)) {
            try {
                $text = [System.IO.File]::ReadAllText($f.FullName)
                if (-not $text.Contains($data.session_id)) { continue }  # skip the JSON parse for other chats
                $s = $text | ConvertFrom-Json
                if ($s.sessionId -eq $data.session_id -and $s.cwd) { return $s.cwd }
            }
            catch { }
        }
    }
    return $data.cwd
}

$cwd = $data.cwd
$projectDir = Project-Dir $data
$folder = if ($projectDir) { Split-Path -Leaf $projectDir } else { '' }
$isWorktree = $false
if ($projectDir) { $isWorktree = Test-Path -PathType Leaf (Join-Path $projectDir '.git') }

$status = [ordered]@{
    session_id    = $sessionId
    cwd           = $cwd
    project_dir   = $projectDir  # full start folder, may use forward slashes; the sidebar click opens it
    folder        = $folder
    worktree      = $isWorktree
    worktree_name = $folder
    state         = $state
    message       = $message
    tool_name     = $data.tool_name
    background    = $background  # running background tasks; set on Stop only, 0 otherwise
    timestamp     = (Get-Date).ToString('o')
}

Save-Status $status
