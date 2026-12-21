// The sidebar: every running session in one tree, grouped by state or by project (sessionList.ts),
// and a badge on the Activity Bar icon with the waiting + done count. A title-bar button switches
// the grouping; the choice is kept in `globalState`, so other windows pick it up when they reload.
// A project with a hand-set status (to-do #28) shows it after its name, in its colour, and stays
// listed as "Closed" when no chat of it runs; it is parked, so its done chats aren't counted.
// Grouped by project, a header dragged onto another project takes its place (to-do #40), and
// dividers with a text and a colour can be put between the headers and dragged the same way; the
// setting `sessionInbox.dividerStyle` draws one as one row or three (to-do #42).
import { readFile } from "node:fs/promises";
import * as vscode from "vscode";
import { parseFocus, staleDays, type Focus } from "./focus.ts";
import {
  drawnStatus,
  folderQualifiers,
  groupFolder,
  groupSessions,
  parkedTest,
  qualifiedLabel,
  rowLabel,
  sessionDescription,
  sessionFolder,
  sessionLabel,
  sessionTooltip,
  type GroupBy,
  type SessionGroup,
} from "./sessionList.ts";
import {
  defaultIcon,
  focusPath,
  iconChoices,
  projectIcon,
  nameKey,
  projectName,
  projectStatus,
  projectStatusColor,
  shownName,
  stateIcons,
  statusProjects,
  withIcon,
  withName,
  type StatusProject,
} from "./projectLook.ts";
import { movedOrder, placeDividers, type DividerRow, type OrderRef } from "./projectOrder.ts";
import {
  dividerStyle,
  dividerStyleSetting,
  projectLooks,
  projectOrder,
  projectOrderSetting,
  projectsSetting,
  updateProjectOrder,
  updateProjects,
  type DividerStyle,
} from "./projectSetting.ts";
import { canMarkLater } from "./later.ts";
import { searchItems, type SearchTarget } from "./search.ts";
import { canMarkYourTurn, isMarkedYourTurn } from "./yourTurn.ts";
import { countedAs, countStates, summarize, type SessionState, type SessionStatus } from "./statusFolder.ts";

// Each node keeps the grouping it was built under, so a node VS Code still holds from before a
// switch is drawn the way it was built.
export type Node =
  | { kind: "group"; group: SessionGroup; by: GroupBy }
  | { kind: "session"; status: SessionStatus; by: GroupBy }
  // A project with a status and no chat running: "Closed" under its header, or a row in "Closed".
  | { kind: "closed"; project: StatusProject; by: GroupBy }
  // A project's "Now:" line, the first row under its header (grouped by project only).
  | { kind: "focus"; groupId: string; file: string; focus: Focus }
  // A divider between project headers (grouped by project only): its text row, or with the
  // "aboveAndBelow" style the line row above or below it, which act as the divider too.
  | { kind: "divider"; divider: DividerRow; part: "text" | "above" | "below"; style: DividerStyle };

// Theme colours, so they suit light and dark themes.
const colors: Record<SessionState, vscode.ThemeColor> = {
  waiting: new vscode.ThemeColor("list.warningForeground"),
  done: new vscode.ThemeColor("charts.green"),
  working: new vscode.ThemeColor("charts.blue"),
  open: new vscode.ThemeColor("descriptionForeground"),
};
const icons: Record<SessionState, vscode.ThemeIcon> = {
  waiting: new vscode.ThemeIcon(stateIcons.waiting, colors.waiting),
  done: new vscode.ThemeIcon(stateIcons.done, colors.done),
  working: new vscode.ThemeIcon("loading~spin", colors.working),
  open: new vscode.ThemeIcon("circle-outline", colors.open),
};
// A chat marked for later (to-do #33): a clock, grey like `open`.
const laterIcon = new vscode.ThemeIcon("clock", colors.open);
// Most urgent first: a project header's folder takes the colour of the first state it holds; a done
// marked for later is grey, below working.
const urgency: readonly ("later" | SessionState)[] = ["waiting", "done", "working", "later", "open"];
// Starts collapsed: the least urgent group, and after a VS Code restart it can hold every chat.
// VS Code keeps it open once expanded, as the group's id doesn't change.
const collapsedGroups: readonly string[] = ["state:open"];
// A focus block older than this gets a note in its hover.
const staleAfterDays = 14;
const closedIcon = new vscode.ThemeIcon("circle-slash", colors.open);
// A divider's line, cut off by the view's width.
const dividerLine = "─".repeat(60);
// A divider's text row with lines above and below: an empty icon, so its text starts where the
// project names start, coloured or not (a row with a URI, for its colour, and no icon would get the
// file icon theme's file icon).
const blankIcon = new vscode.ThemeIcon("blank");
// The start of a coloured divider's line, in the icon's place: a row with no icon starts at the icon
// column, the farthest left a row can draw, but a coloured one needs an icon.
const lineIconName = "chrome-minimize";
// The made-up URI of a divider row with a colour: the colour is its query (provideFileDecoration).
const dividerScheme = "session-inbox-divider";
// The made-up URI a row naming a project gets when its status has a colour, so the decoration
// provider below colours its label (the only way to colour a tree row's text).
const decorationScheme = "session-inbox-project";

const groupByKey = "sessionInbox.groupBy";

export class Sidebar
  implements vscode.TreeDataProvider<Node>, vscode.TreeDragAndDropController<Node>, vscode.FileDecorationProvider, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<undefined>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly decorationsChanged = new vscode.EventEmitter<undefined>();
  readonly onDidChangeFileDecorations = this.decorationsChanged.event;
  private readonly decorations: vscode.Disposable;
  private readonly view: vscode.TreeView<Node>;
  private statuses: readonly SessionStatus[] = [];
  private groups: SessionGroup[] = [];
  // Grouped by state, the parent folder a chat's row adds when its folder name isn't unique (to-do #48).
  private qualifierOf: (status: SessionStatus) => string | undefined = () => undefined;
  private groupBy: GroupBy;
  // The time the ages are measured against, set per update so all rows agree.
  private now = Date.now();
  private disposed = false;
  // The `sessionInbox.projects` setting, re-read when it changes (in any window: settings are shared).
  private looks = projectLooks();
  // The `sessionInbox.projectOrder` and `sessionInbox.dividerStyle` settings, re-read like `looks`.
  private order = projectOrder();
  private dividerStyle = dividerStyle();
  private readonly configListener: vscode.Disposable;
  // The tree's own mime type, which carries the dragged rows (handleDrag).
  private readonly treeMime: string;
  readonly dropMimeTypes: readonly string[];
  readonly dragMimeTypes: readonly string[] = [];
  // The focus files of the projects shown: absolute path → text (undefined when unreadable) and
  // its parsed block. Re-read on every update, which also comes with every hook event and every
  // 30 s (docs/decisions.md).
  private focusFiles = new Map<string, { text: string | undefined; focus: Focus | undefined }>();
  private focusReads = 0;
  // The problem last logged per focus file, so the log gets one line per problem, not per update.
  private readonly reported = new Map<string, string>();
  private log: vscode.LogOutputChannel | undefined;
  // The rows as last drawn (look), so a read that changes nothing shown doesn't redraw (redraw).
  private drawn: string | undefined;

  private readonly state: vscode.Memento;

  // `state` is `ExtensionContext.globalState`; anything but "project" there counts as "state".
  constructor(viewId: string, state: vscode.Memento) {
    this.state = state;
    this.groupBy = state.get(groupByKey) === "project" ? "project" : "state";
    this.treeMime = `application/vnd.code.tree.${viewId.toLowerCase()}`;
    this.dropMimeTypes = [this.treeMime];
    this.view = vscode.window.createTreeView(viewId, { treeDataProvider: this, dragAndDropController: this });
    this.decorations = vscode.window.registerFileDecorationProvider(this);
    this.configListener = vscode.workspace.onDidChangeConfiguration((event) => {
      const looks = event.affectsConfiguration(projectsSetting);
      if (!looks && !event.affectsConfiguration(projectOrderSetting) && !event.affectsConfiguration(dividerStyleSetting)) return;
      this.looks = projectLooks();
      this.order = projectOrder();
      this.dividerStyle = dividerStyle();
      if (looks) this.decorationsChanged.fire(undefined);
      this.regroup();
    });
    void this.showGroupBy();
  }

  // Regroups the rows at once and saves the choice; the button swaps through the context key.
  async setGroupBy(groupBy: GroupBy): Promise<void> {
    if (this.disposed) return;
    this.groupBy = groupBy;
    this.regroup();
    await Promise.all([this.state.update(groupByKey, groupBy), this.showGroupBy()]);
  }

  private async showGroupBy(): Promise<void> {
    await vscode.commands.executeCommand("setContext", groupByKey, this.groupBy);
  }

  // Also the badge: a status set or cleared parks or unparks a project's done chats (to-do #28).
  private regroup(): void {
    const parked = statusProjects(this.looks);
    const looks = this.looks;
    this.groups = groupSessions(this.statuses, this.groupBy, parked, this.order, (label, folder) => projectName(looks, label, folder));
    this.qualifierOf = folderQualifiers(this.statuses);
    const { needsYou, headline } = summarize(countStates(this.statuses, parkedTest(parked)));
    this.view.badge = needsYou > 0 ? { value: needsYou, tooltip: headline } : undefined;
    this.redraw();
    if (this.groupBy === "project") void this.readFocus();
  }

  // Redraws only when a row would look different or its commands would get other data. A redraw
  // makes VS Code forget its rows until it has fetched them again, and a menu click in that gap
  // reaches its command with no row (to-do #39, docs/research/gui-testing.md); most reads change
  // nothing shown (a working chat's tool calls, a 30 s tick between age steps).
  private redraw(): void {
    const look = this.look();
    if (look === this.drawn) return;
    this.drawn = look;
    this.changed.fire(undefined);
  }

  // Every row as VS Code would get it, collapsed groups' rows included, top to bottom, as JSON. A
  // hover in Markdown and an icon are taken apart, as JSON can't be relied on to see into them; a
  // session row's command is fixed but for its status (drawnStatus).
  private look(): string {
    const rows: unknown[] = [];
    const add = (parent?: Node): void => {
      for (const node of this.getChildren(parent)) {
        const item = this.getTreeItem(node);
        const { tooltip, iconPath } = item;
        rows.push({
          ...item,
          tooltip: tooltip instanceof vscode.MarkdownString ? tooltip.value : tooltip,
          iconPath: iconPath instanceof vscode.ThemeIcon ? [iconPath.id, iconPath.color?.id] : iconPath,
          command: node.kind === "session" ? drawnStatus(node.status) : item.command,
        });
        add(node);
      }
    };
    add();
    return JSON.stringify(rows);
  }

  // A project's focus file (from the setting, or the default) in its folder (groupFolder: a
  // session's, or the one saved with a closed project's status); undefined when turned off or
  // there's no folder.
  private focusPath(group: SessionGroup): { path: string; file: string; set: boolean } | undefined {
    return focusPath(this.looks, group.label, groupFolder(group));
  }

  // Reads every shown project's focus file and redraws when any text changed. A read that an
  // newer one overtook is dropped, so a slow disk can't put old text back.
  private async readFocus(): Promise<void> {
    const read = ++this.focusReads;
    const focusPaths = this.groups.map((group) => this.focusPath(group)).filter((focus) => focus !== undefined);
    const paths = new Set(focusPaths.map((focus) => focus.path));
    // Only a path typed by hand logs; a default file without the block is a project that has none yet.
    const setPaths = new Set(focusPaths.filter((focus) => focus.set).map((focus) => focus.path));
    const texts = new Map(
      await Promise.all(
        [...paths].map(async (path) => [path, await readFile(path, "utf8").catch(() => undefined)] as const),
      ),
    );
    if (this.disposed || read !== this.focusReads) return;
    const changed =
      texts.size !== this.focusFiles.size ||
      [...texts].some(([path, text]) => !this.focusFiles.has(path) || this.focusFiles.get(path)?.text !== text);
    if (changed) {
      this.focusFiles = new Map(
        [...texts].map(([path, text]) => [path, { text, focus: text === undefined ? undefined : parseFocus(text) }]),
      );
    }
    // Checked on every read, not only on a text change: a path can become set by hand while its
    // text stays the same. A path no longer set forgets its problem, so setting it again logs.
    for (const path of this.reported.keys()) if (!setPaths.has(path)) this.reported.delete(path);
    for (const [path, { text, focus }] of this.focusFiles) {
      if (setPaths.has(path)) this.reportFocus(path, text, focus);
    }
    if (changed) this.redraw();
  }

  // One line in the output channel when a focus file can't be used, again only after it was fixed.
  private reportFocus(path: string, text: string | undefined, focus: Focus | undefined): void {
    const problem =
      text === undefined
        ? "can't be read"
        : !focus
          ? 'has no "## Where we are" section'
          : !focus.now
            ? 'has no "Now:" line in its "## Where we are" section'
            : undefined;
    if (!problem) {
      this.reported.delete(path);
      return;
    }
    if (this.reported.get(path) === problem) return;
    this.reported.set(path, problem);
    this.log ??= vscode.window.createOutputChannel("Session Inbox", { log: true });
    this.log.warn(`Focus file ${path} ${problem}, so no focus row is shown.`);
  }

  // The focus row for a project, when its file is read and has a "Now:" line.
  private focusNode(group: SessionGroup): Node | undefined {
    const target = this.focusPath(group);
    const focus = target && this.focusFiles.get(target.path)?.focus;
    return target && focus?.now ? { kind: "focus", groupId: group.id, file: target.file, focus } : undefined;
  }

  // Called with every read, including the 30 s tick that moves the age text on.
  update(statuses: readonly SessionStatus[]): void {
    // A read that finishes during shutdown must not touch a disposed view.
    if (this.disposed) return;
    this.statuses = statuses;
    this.now = Date.now();
    this.regroup();
  }

  // Only project headers and dividers, grouped by project, carry anything; other rows can be dragged
  // but their drop does nothing.
  handleDrag(source: readonly Node[], dataTransfer: vscode.DataTransfer): void {
    const rows = source.filter(isMovable);
    if (rows.length > 0) dataTransfer.set(this.treeMime, new vscode.DataTransferItem(rows));
  }

  // A header or divider dropped on a project (any of its rows) or a divider takes its place; on the
  // empty space below the list it goes last (projectOrder.ts). Saved in the user setting, whose
  // change event redraws every window.
  async handleDrop(target: Node | undefined, dataTransfer: vscode.DataTransfer): Promise<void> {
    if (this.groupBy !== "project") return;
    const value: unknown = dataTransfer.get(this.treeMime)?.value;
    const dragged = Array.isArray(value) ? value.find(isMovable) : undefined;
    if (!dragged) return;
    // A row VS Code kept from before a switch to "by state" says nothing about a place.
    if (target && "by" in target && target.by !== "project") return;
    const order = movedOrder(this.order, this.shownProjects(), this.refOf(dragged), target && this.refOf(target));
    if (order) await updateProjectOrder(order);
  }

  // The project headers' order keys (a name, or `name|folder` for one of same-named folders), top to
  // bottom; none when grouped by state (the group names aren't projects), e.g. after a switch while
  // Add Divider Above… waited for its text.
  shownProjects(): string[] {
    return this.groupBy === "project" ? this.groups.map((group) => group.key) : [];
  }

  // What a row stands for in the order, grouped by project: the nth divider, or the project it
  // belongs to by its order key (SessionGroup.key): its header's, its chats' and Closed row's, or a
  // focus row's group's (matched ignoring case anyway).
  private refOf(node: Node): OrderRef {
    if (node.kind === "divider") return node.divider;
    if (node.kind === "group") return node.group.key;
    if (node.kind === "session") return this.groups.find((group) => group.sessions.includes(node.status))?.key ?? sessionLabel(node.status);
    if (node.kind === "closed") return node.project.label;
    return this.groups.find((group) => group.id === node.groupId)?.key ?? node.groupId.replace(/^project:/, "").split("|")[0];
  }

  getChildren(node?: Node): Node[] {
    if (!node) {
      // Grouped by project the dividers go between the headers; with no project at all, none is
      // drawn, so the welcome text shows.
      if (this.groupBy !== "project" || this.groups.length === 0) {
        return this.groups.map((group) => ({ kind: "group", group, by: this.groupBy }));
      }
      const style = this.dividerStyle;
      const parts = style === "aboveAndBelow" ? (["above", "text", "below"] as const) : (["text"] as const);
      return placeDividers(this.groups, (group) => group.key, this.order).flatMap((row): Node[] =>
        "project" in row
          ? [{ kind: "group", group: row.project, by: "project" }]
          : parts.map((part) => ({ kind: "divider", divider: row.divider, part, style })),
      );
    }
    if (node.kind === "group") {
      const rows: Node[] = [
        ...node.group.sessions.map((status) => ({ kind: "session" as const, status, by: node.by })),
        ...node.group.closed.map((project) => ({ kind: "closed" as const, project, by: node.by })),
      ];
      const focus = node.by === "project" ? this.focusNode(node.group) : undefined;
      return focus ? [focus, ...rows] : rows;
    }
    return [];
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === "focus") return focusItem(node.focus, node.file, node.groupId, this.now);
    if (node.kind === "divider") return dividerItem(node);
    if (node.kind === "closed") return this.closedItem(node.project, node.by);
    if (node.kind === "group") {
      const { group } = node;
      const status = node.by === "project" ? projectStatus(this.looks, group.label) : undefined;
      const name = node.by === "project" ? shownName(this.looks, group.label, groupFolder(group), group.qualifier) : group.label;
      const label = status ? `${name} · ${status}` : name;
      const item = new vscode.TreeItem(
        label,
        collapsedGroups.includes(group.id) ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded,
      );
      item.id = group.id;
      item.description = group.description;
      if (node.by === "project") {
        this.decorate(item, group.label);
        item.iconPath = new vscode.ThemeIcon(this.iconName(item, projectIcon(this.looks, group.label)), projectColor(group.sessions));
        item.tooltip = [groupFolder(group), status].filter(Boolean).join("\n") || group.label;
        // Shows "Rename…", "Set Icon…", "Reset Icon" and the status commands on right-click (package.json,
        // view/item/context); ".status" adds "Set Status Color…" and "Clear Project Status".
        item.contextValue = status ? "project.status" : "project";
        // A closed project's name opens its folder, like its "Closed" row (to-do #45). With a command
        // VS Code folds a header by its arrow only; the other headers have none and fold by name too.
        const [closed] = group.closed;
        if (closed) item.command = openProjectCommand(closed, node.by);
      }
      return item;
    }
    const { status } = node;
    const label =
      node.by === "state" ? this.withStatus(sessionLabel(status), this.qualifierOf(status), sessionFolder(status)) : rowLabel(status, node.by);
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    // No id: VS Code rejects duplicate ids, and two files can hold the same session_id.
    item.iconPath = sessionIcon(status);
    item.description = sessionDescription(status, this.now);
    item.tooltip = sessionTooltip(status, this.now);
    item.command = { command: "sessionInbox.openSession", title: "Open window", arguments: [status] };
    // Shows "Mark for Later" (".markable") or "Remove from Later" (".later"), and "Mark as Your Turn"
    // (".turnable") or "Remove Your Turn" (".turn") on right-click (package.json, view/item/context).
    // Grouped by state no header names the project, so the row also gets the status commands
    // ("session", and ".status" last) and colour; grouped by project it is a "chat".
    // A parked project's done isn't counted anyway, so it gets no "Mark for Later"; its open chat no
    // "Mark as Your Turn" (it would only move to Parked).
    const parked = projectStatus(this.looks, sessionLabel(status)) !== undefined;
    const later = status.later === true ? ".later" : canMarkLater(status) && !(parked && status.state === "done") ? ".markable" : "";
    const turn = isMarkedYourTurn(status) ? ".turn" : canMarkYourTurn(status) && !parked ? ".turnable" : "";
    if (node.by === "state") {
      this.decorate(item, sessionLabel(status));
      item.contextValue = `session${later}${turn}${parked ? ".status" : ""}`;
    } else {
      item.contextValue = `chat${later}${turn}`;
    }
    return item;
  }

  // Search Sessions… (to-do #46): every chat and project as the tree holds them now, with the
  // rows' icons; the colour of a project's status isn't shown (a pick list can't colour its text).
  searchItems(): (vscode.QuickPickItem & { target: SearchTarget })[] {
    const looks = this.looks;
    return searchItems(
      this.statuses,
      statusProjects(looks),
      this.order,
      (label) => projectStatus(looks, label),
      Date.now(),
      looks,
    ).map(
      ({ label, description, detail, target }) => ({
        label,
        description,
        detail,
        target,
        iconPath:
          target.kind === "session"
            ? sessionIcon(target.status)
            : target.kind === "closed"
              ? closedIcon
              : new vscode.ThemeIcon(projectIcon(looks, target.label), projectColor(target.sessions)),
      }),
    );
  }

  // A closed project's row: "Closed" under its header, or its name in the "Closed" group.
  private closedItem(project: StatusProject, by: GroupBy): vscode.TreeItem {
    const name = by === "project" ? "Closed" : this.withStatus(project.label, undefined, project.folder);
    const item = new vscode.TreeItem(name, vscode.TreeItemCollapsibleState.None);
    if (by === "state") this.decorate(item, project.label);
    item.iconPath = closedIcon;
    const folder = project.folder ?? "No folder saved: set the status again from the project's window.";
    item.tooltip = `${folder}\n${project.status}`;
    item.command = openProjectCommand(project, by);
    item.contextValue = "closed.status";
    return item;
  }

  // `PeacefreeWeb · On hold`, or the name alone when the project has no status; its own name
  // (to-do #50) in place of the folder name.
  private withStatus(label: string, qualifier?: string, folder?: string): string {
    const status = projectStatus(this.looks, label);
    const name = shownName(this.looks, label, folder, qualifier);
    return status ? `${name} · ${status}` : name;
  }

  // Gives a row naming a project the URI its status colour hangs on, when it has one.
  private decorate(item: vscode.TreeItem, label: string): void {
    if (this.statusColor(label)) item.resourceUri = vscode.Uri.from({ scheme: decorationScheme, path: `/${label}` });
  }

  // With a URI, VS Code draws the file icon theme's icon in place of the `folder` and `file`
  // codicons (and without the state colour); `symbol-folder` and `symbol-file` look the same and
  // are kept.
  private iconName(item: vscode.TreeItem, icon: string): string {
    if (!item.resourceUri) return icon;
    return icon === "folder" ? "symbol-folder" : icon === "file" ? "symbol-file" : icon;
  }

  // The colour of a project's status; none without a status (a `statusColor` left alone in
  // settings.json), as then nothing on the row could clear it.
  private statusColor(label: string): string | undefined {
    return projectStatus(this.looks, label) ? projectStatusColor(this.looks, label) : undefined;
  }

  // The colour of a row's label: its project's status colour (decorate).
  provideFileDecoration(uri: vscode.Uri): vscode.FileDecoration | undefined {
    if (uri.scheme === dividerScheme) return new vscode.FileDecoration(undefined, undefined, new vscode.ThemeColor(uri.query));
    if (uri.scheme !== decorationScheme) return undefined;
    const color = this.statusColor(uri.path.slice(1));
    return color === undefined ? undefined : new vscode.FileDecoration(undefined, undefined, new vscode.ThemeColor(color));
  }

  dispose(): void {
    this.disposed = true;
    this.configListener.dispose();
    this.decorations.dispose();
    this.log?.dispose();
    this.view.dispose();
    this.changed.dispose();
    this.decorationsChanged.dispose();
  }
}

// A chat row's icon: its state, or a clock when marked for later.
function sessionIcon(status: SessionStatus): vscode.ThemeIcon {
  return status.later === true ? laterIcon : icons[status.state];
}

// A project header's icon colour: the most urgent state among its chats (urgency), none when closed.
function projectColor(sessions: readonly SessionStatus[]): vscode.ThemeColor | undefined {
  const top = urgency.find((key) => sessions.some((s) => countedAs(s) === key));
  return top === "later" ? colors.open : top && colors[top];
}

// The click of a closed project's row and header: opens its saved folder (extension.ts, openProject).
function openProjectCommand(project: StatusProject, by: GroupBy): vscode.Command {
  const row: Node = { kind: "closed", project, by };
  return { command: "sessionInbox.openProject", title: "Open folder", arguments: [row] };
}

// A project header grouped by project, or a divider: the rows that can be dragged. Also checks a
// dragged row that came back through VS Code.
function isMovable(node: unknown): node is Extract<Node, { kind: "group" | "divider" }> {
  if (typeof node !== "object" || node === null) return false;
  const { kind, by } = node as { kind?: unknown; by?: unknown };
  return (kind === "group" && by === "project") || kind === "divider";
}


// `── Work ──────` ("inline"), or the text and the line rows above and below it ("aboveAndBelow"):
// the line in the label, not the dimmer description, so it is as bright as a project's name and
// takes the colour. Each line starts at the icon column, the farthest left a tree row draws (the
// arrow column stays empty on every row): with no icon, or on a coloured row with a line icon,
// which leaves a small gap before the label (docs/research/gui-testing.md, "What a divider row can
// look like"). Not clickable; any of its rows drags it and has its right-click commands
// (package.json, "divider").
function dividerItem(node: Extract<Node, { kind: "divider" }>): vscode.TreeItem {
  const { divider, part, style } = node;
  const { color } = divider;
  const textRow = part === "text" && style === "aboveAndBelow";
  // On a coloured one-row divider the line icon is the line before the text.
  const lead = color ? "" : "── ";
  const label = part !== "text" ? dividerLine : textRow ? divider.text : `${lead}${divider.text} ${dividerLine}`;
  const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
  // The text too, so after a divider above it goes, VS Code's selection doesn't move onto this one.
  item.id = `divider:${divider.index}:${part}:${divider.text}`;
  if (textRow) item.iconPath = blankIcon;
  else if (color) item.iconPath = new vscode.ThemeIcon(lineIconName, new vscode.ThemeColor(color));
  if (color) item.resourceUri = vscode.Uri.from({ scheme: dividerScheme, path: `/${divider.index}`, query: color });
  item.tooltip = `${divider.text}\nA divider: drag it to move it, right-click to rename, color or remove it.`;
  // The style too, so the menu offers the other one without reading the setting: a `config.` key in
  // a row menu makes VS Code re-render every row on each default configuration change (to-do #43).
  item.contextValue = style === "aboveAndBelow" ? "divider.aboveAndBelow" : "divider";
  return item;
}

// Not clickable; the hover has the whole block, and a note when "Updated:" is old.
function focusItem(focus: Focus, file: string, groupId: string, now: number): vscode.TreeItem {
  const item = new vscode.TreeItem(focus.now ?? "", vscode.TreeItemCollapsibleState.None);
  item.id = `focus:${groupId}`;
  item.iconPath = new vscode.ThemeIcon("target");
  const tooltip = new vscode.MarkdownString("", true);
  tooltip.appendMarkdown("**Where we are** · ").appendText(file).appendMarkdown(`

${focus.block}`);
  const days = staleDays(focus.updated, new Date(now), staleAfterDays);
  if (days !== undefined) tooltip.appendMarkdown(`

$(warning) Not updated for ${days} days`);
  item.tooltip = tooltip;
  return item;
}

// Right-click "Set Icon…" on a project header: a pick of icons, written to the user setting.
export async function pickProjectIcon(node: Node): Promise<void> {
  if (node.kind !== "group") return;
  const { label } = node.group;
  const current = projectIcon(projectLooks(), label);
  // The current icon on top, so Enter or Escape right away changes nothing.
  const choices = [current, ...iconChoices.filter((icon) => icon !== current)];
  const picked = await vscode.window.showQuickPick(
    choices.map((icon) => ({ label: `$(${icon}) ${icon}`, icon, description: icon === current ? "current" : "" })),
    { title: `Icon for ${label}`, placeHolder: "Any other codicon name can be set in settings.json" },
  );
  // The folder is the default, so picking it is a reset (no entry left behind).
  if (picked) await setProjectIcon(label, picked.icon === defaultIcon ? undefined : picked.icon);
}

// Right-click "Rename…" on a project header (to-do #50): the name shown in place of the folder name,
// in every window; for one of same-named folders, that folder's own name (nameKey). Empty, or the
// folder name, goes back to the folder name.
export async function renameProject(node: Node): Promise<void> {
  if (node.kind !== "group") return;
  const { group } = node;
  const { label, qualifier } = group;
  const folder = groupFolder(group);
  const looks = projectLooks();
  const key = nameKey(looks, label, folder, qualifier !== undefined);
  const name = await vscode.window.showInputBox({
    title: `Rename ${qualifiedLabel(label, qualifier)}`,
    value: projectName(looks, label, folder) ?? label,
    prompt:
      qualifier === undefined
        ? "Shown in the sidebar in place of the folder name. Empty: the folder name."
        : "Shown in the sidebar for this folder only. Empty: the folder name.",
  });
  if (name !== undefined) await updateProjects((current) => withName(current, key, label, name), "the name");
}

// Right-click "Reset Icon": back to the folder. Also used by pickProjectIcon.
export async function setProjectIcon(label: string, icon: string | undefined): Promise<void> {
  await updateProjects((looks) => withIcon(looks, label, icon), "the icon");
}
