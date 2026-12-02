// Tells a chat's own process from a program that got its PID after the chat ended without removing
// its ~/.claude/sessions/<pid>.json (Windows reuses PIDs; to-do #32). That file's `procStart` is the
// process's start time as a Windows FILETIME string (measured 2026-12-02, docs/research/hooks.md).
// Node can't read a process's start time on Windows, so one PowerShell call looks up the PIDs not
// asked about before, and each answer is kept per PID + `procStart` (up to 10 min): a process's
// start time never changes. Anything unclear counts the chat as running, so a changed format never
// hides a live chat.
// A copy of this rule is in tray/session-tray.ps1 (Is-Reused). No `vscode` import.
import { execFile } from "node:child_process";

// Start times (FILETIME: 100 ns since 1601, UTC) of the given PIDs. A PID that is missing from the
// map couldn't be read (exited, or another user's process).
export type StartTimeLookup = (pids: readonly number[]) => Promise<Map<number, bigint>>;

const unitsPerMs = 10_000n;
const unixEpoch = 116_444_736_000_000_000n;
const dayMs = 86_400_000;
// The same process if the two times are this close (1 s), so a change in how `procStart` is rounded
// doesn't hide live chats. A program that got the PID started after the chat ended, so only a chat
// that ran for less than this goes unnoticed.
const tolerance = 10_000_000n;

// Unix ms as a FILETIME.
export function fileTime(ms: number): bigint {
  return BigInt(Math.round(ms)) * unitsPerMs + unixEpoch;
}

// `procStart` as a FILETIME, or undefined unless it is a string of digits that falls between 2000
// and tomorrow (a number in other units would be far outside).
export function parseProcStart(value: unknown, now = Date.now()): bigint | undefined {
  if (typeof value !== "string" || !/^[0-9]{1,20}$/.test(value)) return undefined;
  const time = BigInt(value);
  return time >= fileTime(Date.UTC(2000, 0, 1)) && time <= fileTime(now + dayMs) ? time : undefined;
}

// One powershell.exe for all `pids` (~0.2 s, measured 2026-12-02). An empty map if it fails, times
// out, or this isn't Windows: then every chat counts, as without the check. `pids` are integers.
// The timeout is short because every refresh waits for it.
// `exit 0`: a caught error (a PID that has exited) would otherwise end it with exit code 1.
export function powershellStartTimes(pids: readonly number[]): Promise<Map<number, bigint>> {
  const times = new Map<number, bigint>();
  if (process.platform !== "win32" || pids.length === 0) return Promise.resolve(times);
  const script =
    `foreach ($id in ${pids.join(",")}) { try { $p = [Diagnostics.Process]::GetProcessById($id); ` +
    `$t = $p.StartTime; if ($t) { "$id $($t.ToFileTime())" }; $p.Dispose() } catch {} }; exit 0`;
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 5_000 },
      (error, stdout) => {
        if (error) {
          console.error("Session Inbox: couldn't read the start times of chat processes", error);
        } else {
          for (const line of stdout.split(/\r?\n/)) {
            const match = /^(\d+) (\d+)$/.exec(line.trim());
            if (match?.[1] && match[2]) times.set(Number(match[1]), BigInt(match[2]));
          }
        }
        resolve(times);
      },
    );
  });
}

export interface ProcessFile {
  pid: number;
  procStart?: unknown;
}

// All answers are dropped this often, so a lookup that failed is tried again, and so is a chat
// that was killed and had its PID taken between two refreshes (its key never changed). One
// lookup per window per 10 min, besides one per new chat.
export const answersMaxAgeMs = 10 * 60_000;

export class StartCheck {
  private readonly lookup: StartTimeLookup;
  // Per `pid:procStart`: false when another program now has the PID; true when it's the chat's own
  // process or can't be told (lookup failed, start time unreadable). Kept even when unclear, so a
  // lookup that keeps failing doesn't start a process on every refresh.
  private readonly answers = new Map<string, Promise<boolean>>();
  private answersSince = -Infinity;

  constructor(lookup: StartTimeLookup = powershellStartTimes) {
    this.lookup = lookup;
  }

  // The files whose running PID still belongs to their chat. Only PIDs with a new `procStart` are
  // looked up, all in one call; answers for files no longer passed in are dropped.
  async ownProcesses<T extends ProcessFile>(files: readonly T[], now = Date.now()): Promise<T[]> {
    if (now - this.answersSince >= answersMaxAgeMs) {
      this.answers.clear();
      this.answersSince = now;
    }
    const keyed = files.map((file) => {
      const start = parseProcStart(file.procStart, now);
      return { file, start, key: start === undefined ? undefined : `${file.pid}:${start}` };
    });
    const fresh = keyed.filter(({ key }) => key !== undefined && !this.answers.has(key));
    if (fresh.length > 0) {
      const times = this.lookup([...new Set(fresh.map(({ file }) => file.pid))]).catch(() => new Map<number, bigint>());
      for (const { file, start, key } of fresh) {
        if (key === undefined || start === undefined || this.answers.has(key)) continue;
        this.answers.set(key, times.then((found) => isSameStart(found.get(file.pid), start)));
      }
    }
    const current = new Set(keyed.map(({ key }) => key));
    for (const key of this.answers.keys()) if (!current.has(key)) this.answers.delete(key);
    const kept = Promise.resolve(true);
    const own = await Promise.all(keyed.map(({ key }) => (key === undefined ? kept : (this.answers.get(key) ?? kept))));
    return files.filter((_, index) => own[index]);
  }
}

// An unreadable start time can't be told apart, so it counts as the chat's own.
function isSameStart(real: bigint | undefined, start: bigint): boolean {
  if (real === undefined) return true;
  return (real > start ? real - start : start - real) <= tolerance;
}

// The one used by the extension: shared by everything in one extension host (one window).
export const sharedStartCheck = new StartCheck();
