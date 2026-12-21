// The project order set by dragging headers (to-do #40): the user setting
// `sessionInbox.projectOrder`, a list of project names, with dividers among them (to-do #42).
// Grouped by project the listed ones come first in its order, the rest after them A-Z
// (sessionList.ts), so under the last divider. Names are matched ignoring case, like the project
// grouping. No `vscode` import, so the unit tests run in plain Node.
import { isColorId } from "./themeColor.ts";

// A divider row between project headers: its text and, when set, the theme colour of its text and
// lines, e.g. `{ "divider": "Work", "color": "charts.purple" }`.
export interface Divider {
  divider: string;
  color?: string;
}

// An entry of the setting: a project's name, or a divider.
export type OrderEntry = string | Divider;

// A divider row to draw: its text, its colour, and its place among the dividers (from 0, top to
// bottom), as two dividers can have the same text.
export interface DividerRow {
  text: string;
  index: number;
  color?: string;
}

// A row the order functions can move or put a divider above: a project by its name, or a divider
// by its row, found only while the divider at that place still has that text (another window may
// have changed the dividers since the row was drawn).
export type OrderRef = string | DividerRow;

export function isDivider(entry: OrderEntry): entry is Divider {
  return typeof entry !== "string";
}

// The setting's entries without spaces around their text; anything that isn't a non-empty string or
// a divider with non-empty text is left out. A divider's colour is kept as typed, also one that
// isn't a theme colour id (such as a hex code), so writing the order back doesn't erase it;
// placeDividers draws only an id.
export function orderEntries(value: unknown): OrderEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): OrderEntry[] => {
    if (typeof entry === "string") return entry.trim() === "" ? [] : [entry.trim()];
    const { divider, color } = typeof entry === "object" && entry !== null ? (entry as { divider?: unknown; color?: unknown }) : {};
    if (typeof divider !== "string" || divider.trim() === "") return [];
    return [withColor({ divider: divider.trim() }, typeof color === "string" ? color.trim() : undefined)];
  });
}

// `divider` with `color`, or with none when `color` is undefined or empty.
function withColor(divider: Divider, color: string | undefined): Divider {
  return color ? { divider: divider.divider, color } : { divider: divider.divider };
}

// Each listed project's place (lowercase key → index in the list, dividers counted; the first
// spelling wins), and the place of any project not listed: after all of them. A copy of
// same-named folders (`name|folder`, copyKey, to-do #50) not listed itself takes its name's place.
export function orderRank(order: readonly OrderEntry[]): (key: string) => number {
  const places = new Map<string, number>();
  for (const [index, entry] of order.entries()) {
    if (isDivider(entry)) continue;
    const key = entry.toLowerCase();
    if (!places.has(key)) places.set(key, index);
  }
  return (key) => {
    const lower = key.toLowerCase();
    return places.get(lower) ?? places.get(plainKey(lower)) ?? order.length;
  };
}

// `name|folder` → `name`; a plain name as it is.
function plainKey(key: string): string {
  const bar = key.indexOf("|");
  return bar < 0 ? key : key.slice(0, bar);
}

// The rows top to bottom: `projects` (as shown, in rank order) with each divider at its place in
// the order, so the projects not listed come after the last one. Every divider is drawn, also one
// with no project shown under it, so projects can still be dropped on it.
export function placeDividers<T>(
  projects: readonly T[],
  nameOf: (project: T) => string,
  order: readonly OrderEntry[],
): ({ project: T } | { divider: DividerRow })[] {
  const rank = orderRank(order);
  const rows: { place: number; row: { project: T } | { divider: DividerRow } }[] = projects.map((project) => ({
    place: rank(nameOf(project)),
    row: { project },
  }));
  let index = 0;
  for (const [place, entry] of order.entries()) {
    if (!isDivider(entry)) continue;
    const row: DividerRow = { text: entry.divider, index: index++ };
    if (entry.color !== undefined && isColorId(entry.color)) row.color = entry.color;
    rows.push({ place, row: { divider: row } });
  }
  // A stable sort: projects with the same place (not listed) keep their A-Z order.
  return rows.sort((a, b) => a.place - b.place).map(({ row }) => row);
}

// The list after `dragged` was dropped on `target`: it takes the target's place, so dragged down it
// lands below the target and dragged up above it; a project dropped on a divider thus becomes the
// first under it (down) or the last above it (up). `target` undefined (the empty space below the
// list, or a project no longer listed) moves it to the end. `shown` are the project headers top to
// bottom; those not listed yet are added first (after the listed ones, as they are shown), so the
// whole order seen at the drag is kept. Projects listed but not shown (no chat running) keep their
// place among the others. Each project once, under its first spelling. Undefined when the rows
// would stay as they are (dropped on itself, or the last one on the empty space), so nothing is
// written.
export function movedOrder(
  saved: readonly OrderEntry[],
  shown: readonly string[],
  dragged: OrderRef,
  target: OrderRef | undefined,
): OrderEntry[] | undefined {
  const list = fullOrder(saved, shown);
  const from = indexOf(list, dragged);
  const to = target === undefined ? -1 : indexOf(list, target);
  // A divider changed since it was drawn says nothing about a place.
  if (from < 0 || (target !== undefined && typeof target !== "string" && to < 0)) return undefined;
  const shownKeys = new Set(shown.map((name) => name.toLowerCase()));
  // The rows drawn: every divider and the shown projects (the same entries before and after).
  const drawn = (entries: readonly OrderEntry[]) => entries.filter((entry) => isDivider(entry) || shownKeys.has(entry.toLowerCase()));
  const before = drawn(list);
  const [moved] = list.splice(from, 1);
  if (to < 0) list.push(moved);
  else list.splice(to, 0, moved);
  return drawn(list).some((entry, index) => entry !== before[index]) ? list : undefined;
}

// The list with a divider saying `text` just above `above` (Add Divider Above…). Like movedOrder,
// it saves the whole order shown. Undefined when `above` isn't there any more.
export function withDivider(
  saved: readonly OrderEntry[],
  shown: readonly string[],
  above: OrderRef,
  text: string,
): OrderEntry[] | undefined {
  const list = fullOrder(saved, shown);
  const at = indexOf(list, above);
  if (at < 0) return undefined;
  list.splice(at, 0, { divider: text });
  return list;
}

// The list with a divider saying `text` after everything shown (Add Divider… in the sidebar's …
// menu). Like withDivider, it saves the whole order shown first.
export function withDividerAtEnd(saved: readonly OrderEntry[], shown: readonly string[], text: string): OrderEntry[] {
  return [...fullOrder(saved, shown), { divider: text }];
}

// The list with the divider of `row` given `text`; its colour stays.
export function renamedDivider(saved: readonly OrderEntry[], row: DividerRow, text: string): OrderEntry[] | undefined {
  return changedDivider(saved, row, (divider) => withColor({ divider: text }, divider.color));
}

// The list with the divider of `row` in `color`, or with no colour when it is undefined.
export function recoloredDivider(saved: readonly OrderEntry[], row: DividerRow, color: string | undefined): OrderEntry[] | undefined {
  return changedDivider(saved, row, (divider) => withColor(divider, color));
}

// The list without the divider of `row`.
export function withoutDivider(saved: readonly OrderEntry[], row: DividerRow): OrderEntry[] | undefined {
  return changedDivider(saved, row, undefined);
}

// The list with the divider of `row` changed by `change`, or removed when it is undefined. Undefined
// when that divider no longer says what its row said (another window changed the dividers meanwhile).
function changedDivider(
  saved: readonly OrderEntry[],
  row: DividerRow,
  change: ((divider: Divider) => Divider) | undefined,
): OrderEntry[] | undefined {
  const list = [...saved];
  const at = indexOf(list, row);
  const entry = list[at];
  if (entry === undefined || !isDivider(entry)) return undefined;
  if (change === undefined) list.splice(at, 1);
  else list[at] = change(entry);
  return list;
}

// `saved` with each project once (under its first spelling), then the shown projects not listed. A
// shown copy of same-named folders (`name|folder`) not listed whose name is goes just above that
// name, where orderRank drew it, so dragging one copy leaves the others in place (to-do #50).
function fullOrder(saved: readonly OrderEntry[], shown: readonly string[]): OrderEntry[] {
  const listed = new Set(saved.flatMap((entry) => (isDivider(entry) ? [] : [entry.toLowerCase()])));
  const copies = new Map<string, string[]>();
  for (const key of shown) {
    const lower = key.toLowerCase();
    const plain = plainKey(lower);
    if (plain === lower || listed.has(lower) || !listed.has(plain)) continue;
    copies.set(plain, [...(copies.get(plain) ?? []), key]);
  }
  const list: OrderEntry[] = [];
  const keys = new Set<string>();
  const add = (entry: OrderEntry): void => {
    if (!isDivider(entry)) {
      const key = entry.toLowerCase();
      if (keys.has(key)) return;
      keys.add(key);
    }
    list.push(entry);
  };
  for (const entry of saved) {
    if (!isDivider(entry)) for (const copy of copies.get(entry.toLowerCase()) ?? []) add(copy);
    add(entry);
  }
  for (const entry of shown) add(entry);
  return list;
}

// Where `ref` is in `list`: a project matched ignoring case, or the nth divider if it still says the
// row's text; -1 when missing.
function indexOf(list: readonly OrderEntry[], ref: OrderRef): number {
  if (typeof ref === "string") return list.findIndex((entry) => !isDivider(entry) && entry.toLowerCase() === ref.toLowerCase());
  let seen = 0;
  const at = list.findIndex((entry) => isDivider(entry) && seen++ === ref.index);
  const entry = list[at];
  return entry !== undefined && isDivider(entry) && entry.divider === ref.text ? at : -1;
}
