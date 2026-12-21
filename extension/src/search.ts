// Search Sessions… (to-do #46): the pick list's items, built from the same data as the sidebar at
// the moment it opens. One item per chat in the sidebar's state order, then one per project in the
// project order, closed ones included. No `vscode` import, so the unit tests run in plain Node.
import { projectName, shownName, type StatusProject } from "./projectLook.ts";
import type { OrderEntry } from "./projectOrder.ts";
import { folderQualifiers, groupFolder, groupSessions, parkedTest, sessionDescription, sessionFolder, sessionLabel } from "./sessionList.ts";
import { countedAs, type Counts, type SessionStatus } from "./statusFolder.ts";

// What picking an item does: a chat as a click on its row, a project with chats running brings its
// window up (no tab picked), a closed project as a click on its "Closed" row.
export type SearchTarget =
  | { kind: "session"; status: SessionStatus }
  | { kind: "project"; label: string; folder: string | undefined; sessions: readonly SessionStatus[] }
  | { kind: "closed"; project: StatusProject };

export interface SearchItem {
  label: string;
  description: string;
  detail: string | undefined;
  target: SearchTarget;
}

// The sidebar's group names (grouped by state), so typing "done" finds what the Done group holds.
const stateWords: Record<keyof Counts, string> = {
  waiting: "Waiting",
  done: "Done",
  working: "Working",
  later: "Later",
  open: "Open",
  parked: "Parked",
};

// `statusOf`: a project's hand-set status (projectStatus), shown after its name as on the sidebar's rows.
export function searchItems(
  statuses: readonly SessionStatus[],
  parked: readonly StatusProject[],
  order: readonly OrderEntry[],
  statusOf: (label: string) => string | undefined,
  now: number,
  looks?: unknown,
): SearchItem[] {
  // Same-named folders get their parent folder in brackets, as on the sidebar (to-do #48). A project
  // with its own name (`looks`: the setting sessionInbox.projects, to-do #50) shows it, as the
  // sidebar does (shownName); its folder name goes in the description, so typing either finds it.
  const nameOf = (label: string, folder: string | undefined) => projectName(looks, label, folder);
  const named = (label: string, qualifier?: string, folder?: string): string => {
    const status = statusOf(label);
    const name = shownName(looks, label, folder, qualifier);
    return status ? `${name} · ${status}` : name;
  };
  const folderWord = (label: string, folder?: string): string | undefined => (nameOf(label, folder) === undefined ? undefined : label);
  const qualifierOf = folderQualifiers(statuses);
  const isParked = parkedTest(parked);
  const chats = groupSessions(statuses, "state", parked, [], nameOf).flatMap((group) =>
    group.sessions.map((status): SearchItem => {
      // The state word says "Later" already; the message goes on the second line.
      const rest = sessionDescription({ ...status, later: false, message: undefined }, now);
      const message = typeof status.message === "string" ? status.message.replace(/\s+/g, " ").trim() : "";
      return {
        label: named(sessionLabel(status), qualifierOf(status), sessionFolder(status)),
        description: [stateWords[countedAs(status, isParked)], folderWord(sessionLabel(status), sessionFolder(status)), rest]
          .filter(Boolean)
          .join(" · "),
        detail: message || undefined,
        target: { kind: "session", status },
      };
    }),
  );
  const projects = groupSessions(statuses, "project", parked, order, nameOf).map((group): SearchItem => {
    const [closed] = group.closed;
    if (closed) {
      return {
        label: named(group.label, undefined, closed.folder),
        description: ["Closed project", folderWord(group.label, closed.folder)].filter(Boolean).join(" · "),
        detail: undefined,
        target: { kind: "closed", project: closed },
      };
    }
    const folder = groupFolder(group);
    return {
      label: named(group.label, group.qualifier, folder),
      description: ["Project", folderWord(group.label, folder), group.description].filter(Boolean).join(" · "),
      detail: undefined,
      target: { kind: "project", label: group.label, folder, sessions: group.sessions },
    };
  });
  return [...chats, ...projects];
}
