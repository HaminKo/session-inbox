// Chats marked as your turn (to-do #36): a chat shown as open that you know is waiting on you (after a
// restart, when its status file was gone: closed before to-do #35's hook, or cleaned up a week later).
// The click writes the chat's own status file the way the hook would, as `done` with `marked: true`,
// and only when the chat has none, so it never replaces a hook's write. From then on every rule takes
// it for a hook's `done`: counted in each window and the tray, replaced by the chat's next hook write,
// kept by SessionEnd across a restart, and it can be marked for later. No `vscode` import, so the unit
// tests run in plain Node.
import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { idPattern } from "./later.ts";
import { retried } from "./replaceFile.ts";
import { leaf } from "./sessionList.ts";
import type { SessionStatus } from "./statusFolder.ts";

export const yourTurnMessage = "Marked as your turn";

// Whether the row gets "Mark as Your Turn": a chat shown as open (marked for later too: the new file is
// newer than that mark, which so ends by itself). A parked project's chat is left out by the sidebar.
export function canMarkYourTurn(status: SessionStatus): boolean {
  return status.state === "open" && idPattern.test(status.session_id);
}

// Whether the row gets "Remove Your Turn": its file is still the one the click wrote (a hook write
// drops `marked`; SessionEnd keeps it, and the `done`).
export function isMarkedYourTurn(status: SessionStatus): boolean {
  return status.marked === true && status.state === "done";
}

// The file the hook would write for this chat, as hooks/session-status.ps1 builds it: the start folder
// (an open status's `cwd`), its last part, and whether it is a linked worktree (`.git` is a file there).
async function yourTurnStatus(status: SessionStatus, now: number): Promise<SessionStatus & { marked: true }> {
  const projectDir = status.project_dir ?? status.cwd ?? "";
  const folder = leaf(projectDir) ?? "";
  const worktree = projectDir ? await stat(join(projectDir, ".git")).then((git) => git.isFile(), () => false) : false;
  return {
    session_id: status.session_id,
    cwd: status.cwd ?? projectDir,
    project_dir: projectDir,
    folder,
    worktree,
    worktree_name: folder,
    state: "done",
    message: yourTurnMessage,
    tool_name: null,
    background: 0,
    timestamp: new Date(now).toISOString(),
    marked: true,
  };
}

// Writes the open chat's status file as `done`, marked (yourTurnStatus). The file is written under a
// temp name and hard-linked to `<session_id>.json`, which fails if that name is taken, so a reader never
// sees half a file and a hook's file is never replaced. False when the chat has a status file already
// (the hook wrote one meanwhile, or one is hidden: kept by SessionEnd while another tab of the chat
// runs). Throws when it can't be written. The temp name is new each time: one left behind (its delete
// failed) is still a link to the status file, so writing into it would change that file.
export async function markYourTurn(dir: string, status: SessionStatus, now = Date.now()): Promise<boolean> {
  if (!canMarkYourTurn(status)) return false;
  const temp = join(dir, `${status.session_id}.json.${randomUUID()}.tmp`);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(temp, JSON.stringify(await yourTurnStatus(status, now)), "utf8");
    await link(temp, join(dir, `${status.session_id}.json`));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    // Deleting the temp link fails while another process (the tray) has the status file open.
    await retried(() => rm(temp, { force: true })).catch(() => undefined);
  }
}

// Deletes the chat's status file while it is still the one markYourTurn wrote, so the chat shows as
// open again. Never a file the hook wrote: the file is read again before each try, so a hook write
// while a delete waits for the tray to let go of the file is kept. False when the file is gone or no
// longer the mark; throws when it can't be read or deleted.
export async function removeYourTurn(dir: string, status: SessionStatus): Promise<boolean> {
  if (!idPattern.test(status.session_id)) return false;
  const file = join(dir, `${status.session_id}.json`);
  return retried(async () => {
    if (!(await holdsMark(file))) return false;
    await rm(file, { force: true });
    return true;
  });
}

// Whether `file` is a status the click wrote (isMarkedYourTurn); false when it is gone or isn't one
// (a hook wrote since, or it is broken). Throws when it can't be read.
async function holdsMark(file: string): Promise<boolean> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === "object" && data !== null && isMarkedYourTurn(data as SessionStatus);
  } catch {
    return false;
  }
}
