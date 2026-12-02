// Chats marked as seen (to-do #33): a `done` chat you have read but mean to come back to later, left
// out of the count until it changes. Every window and the tray read the marks from
// <status folder>/.seen: `{ "<session_id>": "<timestamp of the status that was seen>" }`. A mark holds
// while the chat's status still has that timestamp, so its next hook write ends it with no clean-up
// step. Not *.json, so no reader takes it for a status. No `vscode` import, so the unit tests run in
// plain Node.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { replaceFile } from "./replaceFile.ts";
import type { SessionStatus } from "./statusFolder.ts";

export const seenFile = ".seen";

// session_id → timestamp. Anything but a JSON object of strings is left out: a broken file marks nothing.
export function parseSeen(text: string): Map<string, string> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return new Map();
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return new Map();
  return new Map(Object.entries(data).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

// The marks: none when the file is missing (or broken, parseSeen); undefined when it is there but
// can't be read just now, so a reader keeps what it had and a writer doesn't overwrite marks it
// never saw.
export async function readSeen(dir: string): Promise<Map<string, string> | undefined> {
  try {
    return parseSeen(await readFile(join(dir, seenFile), "utf8"));
  } catch (error) {
    return isMissing(error) ? new Map() : undefined;
  }
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

// Session ids are UUIDs; a mark with anything else in its key (a path) is never looked up.
const idPattern = /^[A-Za-z0-9_-]+$/;

// Whether a mark still names its chat's current status: false once the chat's status file is gone
// (the chat ended) or holds another timestamp; true while that file can't be read or parsed just
// now (a hook replacing it), so a mark is never dropped by a bad moment.
async function markHolds(dir: string, id: string, time: string): Promise<boolean> {
  if (!idPattern.test(id)) return false;
  let text: string;
  try {
    text = await readFile(join(dir, `${id}.json`), "utf8");
  } catch (error) {
    return !isMissing(error);
  }
  try {
    const data: unknown = JSON.parse(text);
    return typeof data !== "object" || data === null || (data as Record<string, unknown>).timestamp === time;
  } catch {
    return true;
  }
}

// A chat shown as `done` (one waiting on its background task shows as working) whose status is still
// the one that was marked. The tray script has a copy (Is-Seen); test/unit/tray.test.ts keeps them equal.
export function isSeen(status: SessionStatus, marks: ReadonlyMap<string, string>): boolean {
  return status.state === "done" && typeof status.timestamp === "string" && marks.get(status.session_id) === status.timestamp;
}

// Whether the row gets "Mark as Seen": a done chat not marked yet. Without a timestamp no mark could
// match it.
export function canMarkSeen(status: SessionStatus): boolean {
  return status.state === "done" && status.seen !== true && typeof status.timestamp === "string";
}

// Sets `seen` on the statuses that are, from the marks alone: a status file's own `seen` is dropped.
export function withSeen(statuses: readonly SessionStatus[], marks: ReadonlyMap<string, string>): SessionStatus[] {
  return statuses.map((status) => {
    if (isSeen(status, marks)) return { ...status, seen: true };
    return status.seen === undefined ? status : { ...status, seen: false };
  });
}

// One write at a time in this window: each reads the file, so none undoes another, and they share
// replaceFile's temp name.
let writes = Promise.resolve();

// Marks `status` as seen, or removes its mark. Marks that no longer hold (markHolds) are dropped on
// the way. A status that can't be marked (canMarkSeen) changes nothing. Throws when the file can't
// be read (after a few tries) or written.
export function setSeen(dir: string, status: SessionStatus, seen: boolean): Promise<void> {
  const write = writes.then(async () => {
    if (seen && !canMarkSeen(status)) return;
    let marks = await readSeen(dir);
    for (let attempt = 1; !marks && attempt < 5; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      marks = await readSeen(dir);
    }
    if (!marks) throw new Error(`${join(dir, seenFile)} can't be read`);
    const holds = await Promise.all([...marks].map(([id, time]) => markHolds(dir, id, time)));
    const kept = new Map([...marks].filter((_, index) => holds[index]));
    if (seen && typeof status.timestamp === "string") kept.set(status.session_id, status.timestamp);
    else kept.delete(status.session_id);
    await replaceFile(dir, seenFile, JSON.stringify(Object.fromEntries(kept)));
  });
  writes = write.catch(() => undefined);
  return write;
}
