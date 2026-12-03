// Chats marked for later (to-do #33): a done chat, or one shown as open, that you keep for later
// (come back once something else is done, test it later). Not counted, and out of the Open group,
// until the chat writes something new. Every window and the tray read the marks from
// <status folder>/.later: `{ "<session_id>": "<ISO time>" }`, the time of the reply you saw (a done
// chat) or of the click (an open one). A mark holds while the chat's status file is no newer than
// the mark, or there is none (an open chat). A chat keeps its session id across a restart, and the
// hook keeps a done chat's file and its timestamp (to-do #35), so the mark outlasts it. A newer
// status ends it for good: the first window that sees one removes the mark (pruneLater), so a file
// that's gone later can't bring it back. Not *.json, so no reader takes it for a status. No
// `vscode` import, so the unit tests run in plain Node.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { replaceFile } from "./replaceFile.ts";
import type { SessionStatus } from "./statusFolder.ts";

export const laterFile = ".later";

// A mark whose chat has no status file is dropped this long after the mark: an open chat has none,
// and a file SessionEnd kept (to-do #35) is deleted 7 days after its chat closed, so "no file" can't
// tell a closed chat from a dormant tab you'll show later.
export const keepWithoutStatusMs = 30 * 24 * 60 * 60_000;

// session_id → mark time. Anything but a JSON object of strings is left out: a broken file marks nothing.
export function parseLater(text: string): Map<string, string> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return new Map();
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return new Map();
  return new Map(Object.entries(data).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

// The marks: none when the file is missing (or broken, parseLater); undefined when it is there but
// can't be read just now, so a reader keeps what it had and a writer doesn't overwrite marks it
// never saw.
export async function readLater(dir: string): Promise<Map<string, string> | undefined> {
  try {
    return parseLater(await readFile(join(dir, laterFile), "utf8"));
  } catch (error) {
    return isMissing(error) ? new Map() : undefined;
  }
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

// A time as ms since 1970, or NaN. Date.parse takes the hook's 7 decimals and keeps whole ms; the
// tray compares whole ms too.
function time(value: unknown): number {
  return typeof value === "string" ? Date.parse(value) : NaN;
}

// Whether a status file's timestamp is no newer than the mark: both readable, compared in whole ms.
function notNewer(timestamp: unknown, mark: string): boolean {
  const status = time(timestamp);
  const marked = time(mark);
  return !Number.isNaN(status) && !Number.isNaN(marked) && status <= marked;
}

// A chat shown as open (no status file) or as done (one waiting on its background task shows as
// working) with a mark its status is no newer than. The tray script has a copy for done (Is-Later;
// it lists no open chats); test/unit/tray.test.ts keeps them equal.
export function isLater(status: SessionStatus, marks: ReadonlyMap<string, string>): boolean {
  const mark = marks.get(status.session_id);
  if (mark === undefined) return false;
  if (status.state === "open") return !Number.isNaN(time(mark));
  return status.state === "done" && notNewer(status.timestamp, mark);
}

// Whether the row gets "Mark for Later": an open chat, or a done one with a readable timestamp (no
// mark could be compared with any other), not marked yet.
export function canMarkLater(status: SessionStatus): boolean {
  if (status.later === true) return false;
  return status.state === "open" || (status.state === "done" && !Number.isNaN(time(status.timestamp)));
}

// Sets `later` on the statuses that are, from the marks alone: a status file's own `later` is dropped.
export function withLater(statuses: readonly SessionStatus[], marks: ReadonlyMap<string, string>): SessionStatus[] {
  return statuses.map((status) => {
    if (isLater(status, marks)) return { ...status, later: true };
    return status.later === undefined ? status : { ...status, later: false };
  });
}

// Session ids are UUIDs; a mark with anything else in its key (a path) is never looked up, and no
// file is named after one (yourTurn.ts).
export const idPattern = /^[A-Za-z0-9_-]+$/;

// Whether a mark is kept when the file is written: not once its chat's status file is newer (the
// chat did something since), nor when that file has been gone for `keepWithoutStatusMs` after the
// mark. Kept while that file can't be read or parsed just now (a hook replacing it), so a mark is
// never dropped by a bad moment.
async function keepMark(dir: string, id: string, mark: string, now: number): Promise<boolean> {
  const marked = time(mark);
  if (!idPattern.test(id) || Number.isNaN(marked)) return false;
  let text: string;
  try {
    text = await readFile(join(dir, `${id}.json`), "utf8");
  } catch (error) {
    return !isMissing(error) || now - marked < keepWithoutStatusMs;
  }
  try {
    const data: unknown = JSON.parse(text);
    const status = typeof data === "object" && data !== null ? time((data as Record<string, unknown>).timestamp) : NaN;
    return Number.isNaN(status) || status <= marked;
  } catch {
    return true;
  }
}

// What a mark holds: a done chat's own reply time, so a newer reply (even one that came in after the
// row was drawn) ends it and a clock change can't; an open chat's click time, as it has no status.
function markTime(status: SessionStatus, now: number): string {
  const replied = time(status.timestamp);
  return new Date(status.state === "done" && !Number.isNaN(replied) ? replied : now).toISOString();
}

// Whether a status file read is newer than its chat's mark: that mark has ended (pruneLater).
export function hasEndedMark(statuses: readonly SessionStatus[], marks: ReadonlyMap<string, string>): boolean {
  return statuses.some((status) => {
    const mark = marks.get(status.session_id);
    return mark !== undefined && time(status.timestamp) > time(mark);
  });
}

// One write at a time in this window: each reads the file, so none undoes another, and they share
// replaceFile's temp name.
let writes = Promise.resolve();

// Reads the marks, drops those not kept (keepMark), lets `change` edit the rest, and writes them if
// anything changed. Throws when the file can't be read (after a few tries) or written.
function changeMarks(dir: string, now: number, change: (marks: Map<string, string>) => void): Promise<void> {
  const write = writes.then(async () => {
    let marks = await readLater(dir);
    for (let attempt = 1; !marks && attempt < 5; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      marks = await readLater(dir);
    }
    if (!marks) throw new Error(`${join(dir, laterFile)} can't be read`);
    const keep = await Promise.all([...marks].map(([id, mark]) => keepMark(dir, id, mark, now)));
    const kept = new Map([...marks].filter((_, index) => keep[index]));
    change(kept);
    const text = JSON.stringify(Object.fromEntries(kept));
    if (text !== JSON.stringify(Object.fromEntries(marks))) await replaceFile(dir, laterFile, text);
  });
  writes = write.catch(() => undefined);
  return write;
}

// Marks `status` for later (markTime), or removes its mark; other marks that aren't kept are dropped
// on the way. A status that can't be marked (canMarkLater) changes nothing.
export function setLater(dir: string, status: SessionStatus, later: boolean, now = Date.now()): Promise<void> {
  if (later && !canMarkLater(status)) return writes;
  return changeMarks(dir, now, (marks) => {
    if (later) marks.set(status.session_id, markTime(status, now));
    else marks.delete(status.session_id);
  });
}

// Drops the marks that aren't kept, writing only if there were any (SessionSource, on hasEndedMark).
export function pruneLater(dir: string, now = Date.now()): Promise<void> {
  return changeMarks(dir, now, () => undefined);
}
