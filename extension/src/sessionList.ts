// What the sidebar shows, worked out from the statuses: groups, their order, and the text of each
// row. No `vscode` import, so the unit tests run in plain Node.
import type { StatusProject } from "./projectLook.ts";
import { orderRank, type OrderEntry } from "./projectOrder.ts";
import { countedAs, countStates, hasBackground, type Counts, type SessionState, type SessionStatus } from "./statusFolder.ts";

// One header row and the sessions under it; the same shape in both groupings. `id` is
// `state:<state>`, `state:later`, `state:parked`, `state:closed` or `project:<label>`, so the two
// groupings never share a tree item id. A project whose folder name another running folder shares
// is `project:<label>|<folder>` (`|` can't be in a Windows folder name) and has a `qualifier`.
export interface SessionGroup {
  id: string;
  // A project's plain name, what its settings, order and status are kept under (to-do #48).
  label: string;
  // What the project order keeps it under: the label, or `label|folder` (copyKey) for one of
  // same-named folders or a folder the order lists so, so each copy is dragged on its own (to-do #50).
  key: string;
  // Shown after the label in brackets: the parent folder that tells same-named folders apart.
  qualifier?: string;
  description: string;
  sessions: SessionStatus[];
  // Projects with a hand-set status and no chat running (to-do #28): each a "Closed" row that
  // opens its folder. Never counted.
  closed: StatusProject[];
}

// The two ways the sidebar groups sessions; the title-bar button switches between them.
export type GroupBy = "state" | "project";

// The order of the groups by state, and of the rows under a project: chats marked for later
// (to-do #33) after `working`, and a parked project's `done` last (only grouped by state).
const groupOrder: readonly (keyof Counts)[] = ["waiting", "done", "working", "later", "open", "parked"];
const groupNames: Record<keyof Counts, string> = {
  waiting: "Waiting",
  done: "Done",
  working: "Working",
  later: "Later",
  open: "Open",
  parked: "Parked",
};
const stateNames: Record<SessionState, string> = {
  waiting: "Waiting (permission or question)",
  done: "Done (your turn)",
  working: "Working",
  open: "Open (no status yet)",
};

// `parked`: the projects with a status (statusProjects, A-Z); those with no chat running are listed
// as closed. `order`: the project order set by dragging (projectOrder.ts), used grouped by project;
// its dividers are placed by the sidebar (placeDividers). `nameOf`: a project's own name for its
// folder, when known (projectName, to-do #50), which sorts it A-Z in place of its folder name.
export function groupSessions(
  statuses: readonly SessionStatus[],
  by: GroupBy = "state",
  parked: readonly StatusProject[] = [],
  order: readonly OrderEntry[] = [],
  nameOf: (label: string, folder: string | undefined) => string | undefined = () => undefined,
): SessionGroup[] {
  const open = new Set(statuses.map((status) => sessionLabel(status).toLowerCase()));
  const closed = parked.filter((project) => !open.has(project.label.toLowerCase()));
  const sortName = (label: string, folder: string | undefined): string => (nameOf(label, folder) ?? label).toLowerCase();
  return by === "project" ? groupByProject(statuses, closed, order, sortName) : groupByState(statuses, closed, parkedTest(parked), sortName);
}

// Whether a chat belongs to one of `parked` (statusProjects), matched ignoring case like the project
// grouping. Its `done` isn't your turn (to-do #28): countStates counts it apart, and grouped by state
// it has a group of its own.
export function parkedTest(parked: readonly StatusProject[]): (status: SessionStatus) => boolean {
  const labels = new Set(parked.map((project) => project.label.toLowerCase()));
  return (status) => labels.has(sessionLabel(status).toLowerCase());
}

// Waiting, done, working, later, open, a parked project's done (countedAs), then the closed projects;
// empty groups left out, so the Waiting and Done headers add up to the badge. Inside a group in
// rowOrder: the oldest first, working chats A-Z.
function groupByState(
  statuses: readonly SessionStatus[],
  closed: readonly StatusProject[],
  isParked: (status: SessionStatus) => boolean,
  sortName: (label: string, folder: string | undefined) => string,
): SessionGroup[] {
  const order = rowOrder((status) => sortName(sessionLabel(status), sessionFolder(status)));
  const groups: SessionGroup[] = groupOrder
    .map((key) => {
      const sessions = statuses.filter((status) => countedAs(status, isParked) === key).sort(order);
      const label = `${groupNames[key]} (${sessions.length})`;
      return { id: `state:${key}`, label, key: label, description: "", sessions, closed: [] };
    })
    .filter((group) => group.sessions.length > 0);
  if (closed.length > 0) {
    // A-Z by shown name (to-do #50), ties by the folder name.
    const byName = (a: StatusProject, b: StatusProject) =>
      compareProjects(sortName(a.label, a.folder), sortName(b.label, b.folder)) || compareProjects(a.label.toLowerCase(), b.label.toLowerCase());
    const label = `Closed (${closed.length})`;
    groups.push({ id: "state:closed", label, key: label, description: "", sessions: [], closed: [...closed].sort(byName) });
  }
  return groups;
}

// One group per row label ignoring case (Windows folders; a worktree is its own project), shown
// with the lowest of its spellings. The projects in `order` first, in its order (to-do #40), the
// rest A-Z with numbers by value (`todo9` before `todo12`), ties by the key itself, so neither the
// order nor the header text depends on the order files are read.
// The header says `1 waiting · 1 done`; inside, waiting, done, working, later, open, each in rowOrder.
// A parked project's done stays `done` here (its header shows the status). A closed project has a
// header of its own in its place, with no sessions.
// Same-named folders (to-do #48) are a project each, ranked by their name and then A-Z by qualifier.
// A project with its own name (to-do #50) is sorted by it (`sortName`), ties by the folder name; a
// copy of same-named folders is placed by its own entry in `order`, else by its name's (orderRank).
function groupByProject(
  statuses: readonly SessionStatus[],
  closed: readonly StatusProject[],
  order: readonly OrderEntry[],
  sortName: (label: string, folder: string | undefined) => string,
): SessionGroup[] {
  const rows = rowOrder((status) => sortName(sessionLabel(status), sessionFolder(status)));
  const rank = orderRank(order);
  const qualifierOf = folderQualifiers(statuses);
  type Project = {
    name: string;
    label: string;
    qualifier: string | undefined;
    folder: string | undefined;
    sessions: SessionStatus[];
    closed: StatusProject[];
  };
  // A copy's own key while a qualifier tells it apart, or while the order lists it (so a copy
  // dragged into place keeps it after its twins close); else the plain name.
  const listed = new Set(order.flatMap((entry) => (typeof entry === "string" ? [entry.toLowerCase()] : [])));
  const orderKey = (project: Project): string => {
    if (project.folder === undefined) return project.label;
    const key = copyKey(project.label, project.folder);
    return project.qualifier !== undefined || listed.has(key.toLowerCase()) ? key : project.label;
  };
  const projects = new Map<string, Project>();
  for (const status of statuses) {
    const label = sessionLabel(status);
    const name = label.toLowerCase();
    const qualifier = qualifierOf(status);
    const folder = sessionFolder(status);
    const key = qualifier !== undefined && folder !== undefined ? `${name}|${pathKey(folder)}` : name;
    const project = projects.get(key) ?? { name, label, qualifier, folder, sessions: [], closed: [] };
    if (label < project.label) project.label = label;
    project.folder ??= folder;
    project.sessions.push(status);
    projects.set(key, project);
  }
  for (const project of closed) {
    const name = project.label.toLowerCase();
    projects.set(name, { name, label: project.label, qualifier: undefined, folder: project.folder, sessions: [], closed: [project] });
  }
  const byQualifier = (a: Project, b: Project) => compareProjects((a.qualifier ?? "").toLowerCase(), (b.qualifier ?? "").toLowerCase());
  return [...projects]
    .sort(
      ([a, pa], [b, pb]) =>
        rank(orderKey(pa)) - rank(orderKey(pb)) ||
        compareProjects(sortName(pa.label, pa.folder), sortName(pb.label, pb.folder)) ||
        compareProjects(pa.name, pb.name) ||
        byQualifier(pa, pb) ||
        compareProjects(a, b),
    )
    .map(([key, project]) => {
      const { label, qualifier, sessions, closed } = project;
      const counts = countStates(sessions);
      return {
        id: `project:${key}`,
        label,
        key: orderKey(project),
        ...(qualifier !== undefined ? { qualifier } : {}),
        description: groupOrder
          .filter((state) => counts[state] > 0)
          .map((state) => `${counts[state]} ${state}`)
          .join(" · "),
        sessions: sessions.sort((a, b) => groupOrder.indexOf(countedAs(a)) - groupOrder.indexOf(countedAs(b)) || rows(a, b)),
        closed,
      };
    });
}

// Project names (lowercase keys) A-Z with numbers by value (`todo9` before `todo12`), ties by the
// key itself, so the order never depends on the order things were read.
export function compareProjects(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);
}

// The folder of a group's first session that has one (sessionFolder), else the one saved with a
// closed project's status.
export function groupFolder(group: SessionGroup): string | undefined {
  return group.sessions.map(sessionFolder).find((dir) => dir !== undefined) ?? group.closed.find((project) => project.folder)?.folder;
}

// Oldest timestamp first (the session that has waited longest), ones without a readable timestamp
// last. Working chats instead A-Z by project (`sortName`: its shown name, lowercase), then by
// session id: their timestamp moves on with every tool call, and each reorder would redraw the
// sidebar (to-do #39). A group or a project's state never mixes working with other chats, so the two
// orders never meet.
function rowOrder(sortName: (status: SessionStatus) => string): (a: SessionStatus, b: SessionStatus) => number {
  return (a, b) => {
    if (a.state === "working" && b.state === "working") {
      const ids = a.session_id < b.session_id ? -1 : a.session_id > b.session_id ? 1 : 0;
      const [la, lb] = [sessionLabel(a), sessionLabel(b)];
      return compareProjects(sortName(a), sortName(b)) || compareProjects(la.toLowerCase(), lb.toLowerCase()) || ids;
    }
    return (since(a) ?? Infinity) - (since(b) ?? Infinity);
  };
}

// A row's label: grouped by project the header already names the project, so the row names its
// state (`Waiting`, `Done`, `Working`, `Open`, also when marked for later); grouped by state, the project.
export function rowLabel(status: SessionStatus, by: GroupBy): string {
  return by === "project" ? groupNames[status.state] : sessionLabel(status);
}

// A project's name as shown: `name (qualifier)` when a qualifier tells same-named folders apart.
export function qualifiedLabel(label: string, qualifier: string | undefined): string {
  return qualifier ? `${label} (${qualifier})` : label;
}

// Windows paths compared: either slash, any case (the hook writes `c:/...`, VS Code `C:\...`), no
// trailing slash. Like reveal.ts.
function pathKey(path: string): string {
  return path.replace(/[\\/]+/g, "/").replace(/\/$/, "").toLowerCase();
}

// One folder of a project, as the project order and `sessionInbox.projects` keep it apart from its
// same-named copies (to-do #50): `name|c:/work/repo-lane-1/maps/name`. `|` can't be in a Windows
// folder name.
export function copyKey(label: string, folder: string): string {
  return `${label}|${pathKey(folder)}`;
}


// To-do #48: two running folders with the same name (a repo subfolder opened in each of its
// worktrees: `…/repo/maps/x` and `…/repo-lane-1/maps/x`) are told apart by the first parent folder,
// counting up from the name, where they don't all agree: `repo` and `repo-lane-1`. Where that part
// is shared (three or more folders), the folders above it are added until it is unique: `a/repo`,
// `b/repo`. Gives that text for a chat in such a folder, else undefined; a folder that runs out of
// parts first gets its whole path.
export function folderQualifiers(statuses: readonly SessionStatus[]): (status: SessionStatus) => string | undefined {
  const byName = new Map<string, Map<string, string>>();
  for (const status of statuses) {
    const folder = sessionFolder(status);
    if (folder === undefined) continue;
    const name = sessionLabel(status).toLowerCase();
    const folders = byName.get(name) ?? new Map<string, string>();
    if (!folders.has(pathKey(folder))) folders.set(pathKey(folder), folder);
    byName.set(name, folders);
  }
  const qualifiers = new Map<string, string>();
  for (const folders of byName.values()) {
    if (folders.size < 2) continue;
    const parts = [...folders].map(([key, folder]) => ({ key, folder, parts: folder.split(/[\\/]/).filter(Boolean).reverse() }));
    const longest = Math.max(...parts.map((entry) => entry.parts.length));
    let depth = 1;
    while (depth < longest && new Set(parts.map((entry) => entry.parts[depth]?.toLowerCase())).size === 1) depth++;
    const above = (own: readonly string[], top: number) => own.slice(depth, top + 1).reverse().join("/");
    for (const { key, folder, parts: own } of parts) {
      let top = depth;
      const shared = () => parts.some((other) => other.key !== key && above(other.parts, top).toLowerCase() === above(own, top).toLowerCase());
      while (top < own.length && shared()) top++;
      qualifiers.set(key, top < own.length ? above(own, top) : folder);
    }
  }
  return (status) => {
    const folder = sessionFolder(status);
    return folder === undefined ? undefined : qualifiers.get(pathKey(folder));
  };
}

// The project folder; for an older or odd file, the last part of `cwd`, then the session id.
export function sessionLabel(status: SessionStatus): string {
  return text(status.folder) || leaf(text(status.cwd)) || status.session_id;
}

// The last part of a path, either slash; undefined for an empty path.
export function leaf(path: string): string | undefined {
  return path.split(/[\\/]/).filter(Boolean).pop();
}

// The folder a click opens: the chat's start folder. A file written before the hook had
// `project_dir` falls back to `cwd`, but only while it is that folder itself (`cwd` follows the
// shell into subfolders); otherwise undefined, until the session's next hook event rewrites the file.
export function sessionFolder(status: SessionStatus): string | undefined {
  const projectDir = text(status.project_dir);
  if (projectDir) return projectDir;
  const cwd = text(status.cwd);
  const last = leaf(cwd);
  return last && last.toLowerCase() === text(status.folder).toLowerCase() ? cwd : undefined;
}

// `later · worktree · 12 min · <message>`, leaving out what doesn't apply. `working` shows no time: its
// timestamp means last activity, not waiting since (docs/research/hooks.md). Nor does `open`: its
// timestamp is when the chat process started, after a VS Code restart just the restart. A reply
// waiting on its background task (`working` with `background`) says so, then the reply's line.
export function sessionDescription(status: SessionStatus, now: number): string {
  const start = since(status);
  const parts = [
    status.later === true ? "later" : "",
    status.worktree === true ? "worktree" : "",
    onTask(status) ? "background task" : "",
    (status.state === "waiting" || status.state === "done") && start !== undefined ? formatAge(now - start) : "",
    oneLine(status.message),
  ];
  return parts.filter(Boolean).join(" · ");
}

// Full path, state with the clock time it began (last activity for `working`, the reply for one on a
// background task, process start for `open`), full message.
// The date is added when that wasn't today.
export function sessionTooltip(status: SessionStatus, now: number): string {
  const start = since(status);
  const time = start === undefined ? "" : clockTime(new Date(start), new Date(now));
  return [text(status.cwd) || sessionLabel(status), stateLine(status, time), text(status.message)]
    .filter(Boolean)
    .join("\n");
}

function stateLine(status: SessionStatus, time: string): string {
  // Marked for later: the usual line (a done one without "your turn"), then the mark.
  if (status.later === true) {
    const line = status.state === "done" ? (time ? `Done since ${time}` : "Done") : stateLine({ ...status, later: false }, time);
    return `${line}, marked for later`;
  }
  if (!time) return stateNames[status.state];
  if (onTask(status)) return `Working on a background task since ${time}`;
  if (status.state === "working") return `Working, last activity ${time}`;
  if (status.state === "open") return `${stateNames.open}, chat started ${time}`;
  return `${stateNames[status.state]} since ${time}`;
}

// A reply that ended with a background task running, shown as working (statusFolder.ts,
// backgroundAsWorking). Once it falls back to `done` it looks like any other `done`.
function onTask(status: SessionStatus): boolean {
  return status.state === "working" && hasBackground(status);
}

// A row's status as far as a sidebar redraw needs it (sidebar.ts, redraw). A working chat's
// `timestamp` and `tool_name` change with every tool call and no row command reads them; the hover
// shows the time to the minute ("last activity"), and the hover is compared on its own.
export function drawnStatus(status: SessionStatus): SessionStatus {
  return status.state === "working" ? { ...status, timestamp: undefined, tool_name: undefined } : status;
}

// `<1 min`, `12 min`, `1 h 20 min`, `2 d`. A negative age (clock drift) counts as `<1 min`.
export function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d`;
}

// When the status's state began (its timestamp), or undefined if it has none that parses.
export function since(status: SessionStatus): number | undefined {
  const time = Date.parse(text(status.timestamp));
  return Number.isNaN(time) ? undefined : time;
}

// Local time as HH:MM, with YYYY-MM-DD in front when it isn't `today`; the same in every locale.
function clockTime(date: Date, today: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return date.toDateString() === today.toDateString()
    ? time
    : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${time}`;
}

function oneLine(value: unknown): string {
  return text(value).replace(/\s+/g, " ").trim();
}

// Only `session_id` and `state` are checked when a file is read; other fields may hold anything.
function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
