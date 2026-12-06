// The project order set by dragging headers (to-do #40): the user setting
// `sessionInbox.projectOrder`, a list of project names. Grouped by project the listed ones come
// first in its order, the rest after them A-Z (sessionList.ts). Names are matched ignoring case,
// like the project grouping. No `vscode` import, so the unit tests run in plain Node.

// The setting's names without spaces around them; anything that isn't a non-empty string is left out.
export function orderNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((name: unknown) => (typeof name === "string" && name.trim() !== "" ? [name.trim()] : []));
}

// Each listed project's place (lowercase key → index; the first spelling wins), and the place of
// any project not listed: after all of them.
export function orderRank(order: readonly string[]): (key: string) => number {
  const places = new Map<string, number>();
  for (const [index, name] of order.entries()) {
    const key = name.toLowerCase();
    if (!places.has(key)) places.set(key, index);
  }
  return (key) => places.get(key.toLowerCase()) ?? order.length;
}

// The list after `dragged` was dropped on `target`: it takes the target's place, so dragged down it
// lands below the target and dragged up above it. `target` undefined (the empty space below the
// list, or a project no longer listed) moves it to the end. `shown` are the headers top to bottom;
// those not listed yet are added first (after the listed ones, as they are shown), so the whole
// order seen at the drag is kept. Projects listed but not shown (no chat running) keep their place
// among the others. Each project once, under its first spelling. Undefined when the headers would
// stay as they are (dropped on itself, or the last one on the empty space), so nothing is written.
export function movedOrder(
  saved: readonly string[],
  shown: readonly string[],
  dragged: string,
  target: string | undefined,
): string[] | undefined {
  const list: string[] = [];
  const keys = new Set<string>();
  for (const name of [...saved, ...shown]) {
    const key = name.toLowerCase();
    if (keys.has(key)) continue;
    keys.add(key);
    list.push(name);
  }
  const indexOf = (name: string) => list.findIndex((entry) => entry.toLowerCase() === name.toLowerCase());
  const from = indexOf(dragged);
  if (from < 0) return undefined;
  const to = target === undefined ? -1 : indexOf(target);
  const [moved] = list.splice(from, 1);
  if (to < 0) list.push(moved);
  else list.splice(to, 0, moved);
  const shownKeys = new Set(shown.map((name) => name.toLowerCase()));
  const after = list.filter((name) => shownKeys.has(name.toLowerCase()));
  return after.some((name, index) => name.toLowerCase() !== shown[index]?.toLowerCase()) ? list : undefined;
}
