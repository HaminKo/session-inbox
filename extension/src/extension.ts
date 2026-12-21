import { existsSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import { checkHooks, describeProblem, hookVersion, installHooks } from "./installHooks.ts";
import { dueReminders, notifyScript, reminderPayload, sendReminder, waitKey } from "./renotify.ts";
import { holdsFolder, readRevealRequest, shouldReveal, writeRevealRequest } from "./reveal.ts";
import { setLater } from "./later.ts";
import { markYourTurn, removeYourTurn } from "./yourTurn.ts";
import { SessionSource } from "./sessionSource.ts";
import { statusProjects, type StatusProject } from "./projectLook.ts";
import { projectLooks, projectsSetting, updateDividerStyle, updateProjectOrder } from "./projectSetting.ts";
import { parkedTest, sessionFolder } from "./sessionList.ts";
import { pickProjectIcon, renameProject, setProjectIcon, Sidebar, type Node } from "./sidebar.ts";
import { addDivider, addDividerAtEnd, pickDividerColor, removeDivider, renameDivider } from "./dividers.ts";
import { clearProjectStatus, pickProjectStatus, pickProjectStatusColor, pickWindowProjectStatus } from "./projectStatus.ts";
import { countStates, sessionsDir, statusDir, summarize, type SessionStatus } from "./statusFolder.ts";
import { codiconFont, readCodicons } from "./codicons.ts";
import { startTray, stopTray, trayFollower, trayLooks, writeTrayLooks } from "./tray.ts";

export function activate(context: vscode.ExtensionContext): void {
  const sidebar = new Sidebar("sessionInbox.sessions", context.globalState);
  context.subscriptions.push(
    vscode.commands.registerCommand("sessionInbox.groupByProject", () => sidebar.setGroupBy("project")),
    vscode.commands.registerCommand("sessionInbox.groupByState", () => sidebar.setGroupBy("state")),
    vscode.commands.registerCommand("sessionInbox.openSession", openSession),
    vscode.commands.registerCommand("sessionInbox.renameProject", onRow(renameProject)),
    vscode.commands.registerCommand("sessionInbox.setProjectIcon", onRow(pickProjectIcon)),
    vscode.commands.registerCommand(
      "sessionInbox.resetProjectIcon",
      onRow((node) => (node.kind === "group" ? setProjectIcon(node.group.label, undefined) : undefined)),
    ),
    // The "…" menu of the sidebar, grouped by project: back to A-Z, with no dividers (to-dos #40, #42).
    vscode.commands.registerCommand("sessionInbox.resetProjectOrder", () => updateProjectOrder(undefined)),
    vscode.commands.registerCommand("sessionInbox.addDivider", onRow((node) => addDivider(node, () => sidebar.shownProjects()))),
    vscode.commands.registerCommand("sessionInbox.addDividerAtEnd", () => addDividerAtEnd(() => sidebar.shownProjects())),
    vscode.commands.registerCommand("sessionInbox.renameDivider", onRow(renameDivider)),
    vscode.commands.registerCommand("sessionInbox.setDividerColor", onRow(pickDividerColor)),
    vscode.commands.registerCommand("sessionInbox.removeDivider", onRow(removeDivider)),
    // A divider's right-click menu offers the style not in use (package.json, `config.` in `when`).
    vscode.commands.registerCommand("sessionInbox.dividersAboveAndBelow", () => updateDividerStyle("aboveAndBelow")),
    vscode.commands.registerCommand("sessionInbox.dividersInline", () => updateDividerStyle("inline")),
    vscode.commands.registerCommand("sessionInbox.setProjectStatus", onRow(pickProjectStatus)),
    vscode.commands.registerCommand("sessionInbox.setProjectStatusColor", onRow(pickProjectStatusColor)),
    vscode.commands.registerCommand("sessionInbox.clearProjectStatus", onRow(clearProjectStatus)),
    vscode.commands.registerCommand("sessionInbox.setWindowProjectStatus", pickWindowProjectStatus),
    vscode.commands.registerCommand("sessionInbox.openProject", openProject),
    vscode.commands.registerCommand("sessionInbox.search", () => search(sidebar)),
    vscode.commands.registerCommand("sessionInbox.markLater", onRow((node) => markLater(node, true))),
    vscode.commands.registerCommand("sessionInbox.removeLater", onRow((node) => markLater(node, false))),
    vscode.commands.registerCommand("sessionInbox.markYourTurn", onRow((node) => markYourTurnRow(node, true))),
    vscode.commands.registerCommand("sessionInbox.removeYourTurn", onRow((node) => markYourTurnRow(node, false))),
    vscode.commands.registerCommand("sessionInbox.installHooks", () => runInstall(bundledHook(context))),
  );
  warnAboutHooks(context);
  trayIcon(context);

  const source = new SessionSource(statusDir(), sessionsDir());
  context.subscriptions.push(
    source.onChange(statusBar(context)),
    source.onChange((statuses) => sidebar.update(statuses)),
    source.onChange(revealRequests(statusDir())),
    source.onChange(reminders()),
    source,
    sidebar,
  );
}

// A command of a sidebar row's right-click menu. VS Code gives it no row when the tree was redrawn
// just as the menu was clicked (to-do #39, docs/research/gui-testing.md): say so rather than do
// nothing. These commands are hidden from the palette, so a menu click is the usual way to get no
// row (a key bound to one by hand would get the same message).
function onRow(command: (node: Node) => unknown): (node?: Node) => unknown {
  return (node) => {
    if (node) return command(node);
    void vscode.window.showInformationMessage("Session Inbox: the list changed just as you clicked, so nothing was done. Try again.");
    return undefined;
  };
}

// The status bar item with the "needs you" count: redrawn on every read, and from the last read when
// a project's status is set or cleared, which parks or unparks its done chats (to-do #28).
function statusBar(context: vscode.ExtensionContext): (statuses: readonly SessionStatus[]) => void {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  item.name = "Session Inbox";
  item.command = "workbench.view.extension.sessionInbox";
  let last: readonly SessionStatus[] | undefined;
  // Read from the setting only when it changes: the reads come with every tool call of every chat.
  let isParked = parkedTest(statusProjects(projectLooks()));
  const show = () => {
    if (!last) return;
    const { needsYou, text, tooltip } = summarize(countStates(last, isParked));
    item.text = text;
    item.tooltip = tooltip;
    item.backgroundColor = needsYou > 0 ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    item.show();
  };
  context.subscriptions.push(
    item,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(projectsSetting)) return;
      isParked = parkedTest(statusProjects(projectLooks()));
      show();
    }),
  );
  return (statuses) => {
    last = statuses;
    show();
  };
}

// Copied into dist/ by the build (package.json "bundle") from the repo's hooks/session-status.ps1.
function bundledHook(context: vscode.ExtensionContext): string {
  return join(context.extensionPath, "dist", "session-status.ps1");
}

// Starts the tray indicator at startup and when the setting is turned on; closes it when it's turned
// off. While it's on, keeps its menu icons (.tray-looks) in step with the project icons.
// Windows only: the tray is a WinForms script.
function trayIcon(context: vscode.ExtensionContext): void {
  if (process.platform !== "win32") return;
  const script = join(context.extensionPath, "dist", "session-tray.ps1");
  const settings = () => vscode.workspace.getConfiguration("sessionInbox");
  const enabled = () => settings().get<boolean>("trayIcon", false);
  const font = codiconFont(vscode.env.appRoot);
  const chars = readCodicons(font); // read once: the font doesn't change while VS Code runs
  // One write at a time, in order, so an older setting never lands last (they share a temp name).
  let writing = Promise.resolve();
  const writeLooks = () => {
    writing = writing.then(async () => writeTrayLooks(statusDir(), trayLooks(font, await chars, settings().get("projects"))));
    return writing;
  };
  const tray = trayFollower(enabled, { start: () => startTray(script, process.ppid), stop: () => stopTray(script) });
  // Off at startup sends no -Stop: a tray running then is another VS Code's (Insiders has its own settings).
  if (enabled()) {
    void writeLooks();
    void tray.changed();
  }
  context.subscriptions.push(
    tray,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("sessionInbox.trayIcon")) {
        if (enabled()) void writeLooks();
        void tray.changed();
      } else if (event.affectsConfiguration("sessionInbox.projects") && enabled()) void writeLooks();
    }),
  );
}

const hooksDismissedKey = "hooksDismissedVersion";

// One warning per window at startup when the hook is missing, differs, or isn't in settings.json.
// "Don't ask again" holds for this bundled hook only: a new version asks again.
function warnAboutHooks(context: vscode.ExtensionContext): void {
  const source = bundledHook(context);
  let problem: string | undefined;
  let version = "";
  try {
    problem = describeProblem(checkHooks(source));
    if (problem) version = hookVersion(source);
  } catch (error) {
    console.error("Session Inbox: couldn't check the hooks", error);
    return;
  }
  if (!problem || context.globalState.get(hooksDismissedKey) === version) return;
  void vscode.window.showWarningMessage(problem, "Install Hooks", "Don't ask again").then((choice) => {
    if (choice === "Install Hooks") void runInstall(source);
    if (choice === "Don't ask again") void context.globalState.update(hooksDismissedKey, version);
  });
}

async function runInstall(source: string): Promise<void> {
  try {
    const result = installHooks(source);
    if (!result.copied && result.addedEvents.length === 0) {
      void vscode.window.showInformationMessage("Session Inbox: the hooks are already installed.");
      return;
    }
    const done: string[] = [];
    if (result.copied) done.push("copied the status hook to ~/.claude/hooks/");
    if (result.addedEvents.length > 0) done.push(`added it to ${result.addedEvents.join(", ")} in settings.json`);
    const backups = [result.hookBackup, result.settingsBackup].filter((path) => path !== undefined);
    // Claude Code reads hooks in settings.json when a chat starts.
    const restart = result.addedEvents.length > 0 ? " New chats use it; restart chats already running." : "";
    await vscode.window.showInformationMessage(
      `Session Inbox: ${done.join(" and ")}.${restart}${backups.length > 0 ? ` Backup: ${backups.join(", ")}` : ""}`,
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`Session Inbox: couldn't install the hooks: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function workspaceFolders(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
}

// Shows a chat's tab when a click elsewhere (a popup, another window's sidebar) asks this window to.
// Runs on every read of the status folder, which holds the request file: so on its change, and at
// startup for a window the click has just opened.
function revealRequests(dir: string): () => void {
  // Every status file change and the periodic re-read run this too; each request is shown once.
  let handled = "";
  const check = async () => {
    const request = await readRevealRequest(dir);
    if (!request || !shouldReveal(request, workspaceFolders(), Date.now())) return;
    const key = `${request.session_id}@${request.at}`;
    if (key === handled) return;
    handled = key;
    await revealTab(request.session_id);
  };
  return () => void check();
}

// A chat that has waited past sessionInbox.renotifyMinutes gets one more popup (renotify.ts). Runs on
// every read, so also on the 30 s re-read: a reminder comes at most that much late. Only the window
// that has the chat's folder open sends it, so several windows don't each send one. What was sent is
// kept in memory: after a reload, a chat already past the threshold is reminded once more.
function reminders(): (statuses: readonly SessionStatus[]) => void {
  const sent = new Set<string>();
  let toldMissing = false;
  return (statuses) => {
    // notify.ps1 shows nothing while this window has focus; held back instead, the reminder comes
    // on the first read after you leave the window without acting.
    // SESSION_INBOX_IGNORE_FOCUS is for the GUI test only: its window can't lose focus.
    if (vscode.window.state.focused && !process.env.SESSION_INBOX_IGNORE_FOCUS) return;
    // Off: nothing else to do on this hot path (it runs on every tool call of every chat).
    const minutes = vscode.workspace.getConfiguration("sessionInbox").get<number>("renotifyMinutes", 10);
    if (!(minutes > 0)) return;
    const folders = workspaceFolders();
    const folderOf = new Map<SessionStatus, string>();
    for (const status of statuses) {
      const folder = sessionFolder(status);
      if (folder !== undefined && holdsFolder(folders, folder)) folderOf.set(status, folder);
    }
    const now = Date.now();
    const due = dueReminders([...folderOf.keys()], now, minutes, sent);
    if (due.length === 0) return;
    const script = notifyScript();
    if (!existsSync(script)) {
      // Not spent: once a notify.ps1 is there, these waits get their reminder on the next read.
      for (const status of due) sent.delete(waitKey(status));
      if (!toldMissing) {
        toldMissing = true;
        console.error(`Session Inbox: no reminder, ${script} not found`);
        tellNotifyMissing(script);
      }
      return;
    }
    // Said again if the script goes missing later.
    toldMissing = false;
    for (const status of due) {
      const folder = folderOf.get(status) ?? "";
      sendReminder(script, reminderPayload(status, folder, now), folder);
    }
  };
}

// notify.ps1 isn't part of Session Inbox (README "Optional: desktop popups"). Said once per window
// (until the script turns up), on the first reminder that couldn't be sent, so nobody is nagged who
// never lets a chat wait.
function tellNotifyMissing(script: string): void {
  const message =
    `Session Inbox: reminder not sent, ${script} not found. Reminders need your own popup hook ` +
    "there (see the project's README); or turn them off.";
  void vscode.window.showWarningMessage(message, "Turn Off Reminders").then(async (choice) => {
    if (choice !== "Turn Off Reminders") return;
    try {
      await vscode.workspace
        .getConfiguration("sessionInbox")
        .update("renotifyMinutes", 0, vscode.ConfigurationTarget.Global);
    } catch (error) {
      console.error("Session Inbox: couldn't turn reminders off", error);
      void vscode.window.showErrorMessage(
        "Session Inbox: couldn't turn reminders off (is settings.json valid?). Set sessionInbox.renotifyMinutes to 0 by hand.",
      );
    }
  });
}

// Claude Code's own command (internal, docs/research/claude-tabs.md): brings the chat's tab to the
// front, or opens the chat in a new tab. False if it's gone or fails; the window is shown anyway.
async function revealTab(sessionId: string): Promise<boolean> {
  try {
    await vscode.commands.executeCommand("claude-vscode.primaryEditor.open", sessionId);
    return true;
  } catch (error) {
    console.error("Session Inbox: couldn't show the chat's Claude tab", error);
    return false;
  }
}

// A row click. A chat in this window: its tab comes up. Otherwise VS Code focuses the window that
// already has the folder open, or opens a new one (docs/decisions.md 2026-11-01; the click lets VS
// Code take the foreground, so no Windows tricks), and that window shows the tab (revealRequests).
// `status` is undefined when the command is run some other way (it's hidden from the palette).
async function openSession(status?: SessionStatus): Promise<void> {
  if (!status) return;
  const folder = sessionFolder(status);
  if (!folder) {
    void vscode.window.showInformationMessage("Folder not known yet; it updates on the session's next step.");
    return;
  }
  if (folderMissing(folder)) return;
  if (holdsFolder(workspaceFolders(), folder)) {
    // The window is already up, so a failure would look like a click that does nothing.
    if (!(await revealTab(status.session_id))) {
      void vscode.window.showWarningMessage("Couldn't show this chat's Claude tab (is Claude Code installed and up to date?).");
    }
    return;
  }
  // Before opening the folder, so a window that starts up for it finds the request.
  await writeRevealRequest(statusDir(), { session_id: status.session_id, project_dir: folder, at: Date.now() }).catch(
    (error: unknown) => console.error("Session Inbox: couldn't write the reveal request", error),
  );
  await openWindow(folder);
}

// A closed project's row or header: its saved folder's window (no chat runs, so no tab to show).
// `node` is undefined when the command is run some other way (it's hidden from the palette).
async function openProject(node?: Node): Promise<void> {
  if (node?.kind === "closed") await openClosedProject(node.project);
}

async function openClosedProject({ label, folder }: StatusProject): Promise<void> {
  if (!folder) {
    void vscode.window.showInformationMessage(`No folder saved for ${label}: set its status again from its window.`);
    return;
  }
  if (!folderMissing(folder)) await openWindow(folder);
}

// Search Sessions… (to-do #46): a pick list of every chat and project; picking one does what a
// click on its row does. A project with chats running brings its window up, with no tab picked.
async function search(sidebar: Sidebar): Promise<void> {
  const picked = await vscode.window.showQuickPick(sidebar.searchItems(), {
    title: "Search Sessions",
    placeHolder: "Type a project, a state or words of a message",
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (!picked) return;
  const { target } = picked;
  if (target.kind === "session") return openSession(target.status);
  if (target.kind === "closed") return openClosedProject(target.project);
  if (!target.folder) {
    void vscode.window.showInformationMessage("Folder not known yet; it updates on the session's next step.");
    return;
  }
  if (!folderMissing(target.folder)) await openWindow(target.folder);
}

// Right-click "Mark for Later" / "Remove from Later" on a done or open chat's row (to-do #33).
// Written to the status folder, so every window and the tray pick it up through their own reads.
async function markLater(node: Node, later: boolean): Promise<void> {
  if (node.kind !== "session") return;
  try {
    await setLater(statusDir(), node.status, later);
  } catch (error) {
    void vscode.window.showErrorMessage(
      `Session Inbox: couldn't ${later ? "mark the chat for later" : "remove the chat from later"}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// Right-click "Mark as Your Turn" on an open chat's row, or "Remove Your Turn" on one marked so
// (to-do #36): writes or deletes the chat's status file, which every window and the tray read.
async function markYourTurnRow(node: Node, mark: boolean): Promise<void> {
  if (node.kind !== "session") return;
  try {
    const changed = mark ? await markYourTurn(statusDir(), node.status) : await removeYourTurn(statusDir(), node.status);
    if (!changed) {
      void vscode.window.showInformationMessage(
        mark
          ? "Session Inbox: this chat already has a status, so it wasn't marked."
          : "Session Inbox: this chat has no mark to remove any more.",
      );
    }
  } catch (error) {
    void vscode.window.showErrorMessage(
      `Session Inbox: couldn't ${mark ? "mark the chat as your turn" : "remove the mark"}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// A deleted folder (a removed worktree) would open an empty window with an error in it: said instead.
function folderMissing(folder: string): boolean {
  if (existsSync(folder)) return false;
  void vscode.window.showWarningMessage(`Folder not found: ${folder}`);
  return true;
}

// VS Code focuses the window that already has the folder open, or opens a new one.
async function openWindow(folder: string): Promise<void> {
  try {
    await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(folder), { forceNewWindow: true });
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't open ${folder}: ${String(error)}`);
  }
}
