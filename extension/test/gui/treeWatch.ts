// Watches the Sessions tree's rows for DOM changes in the page: every redraw replaces them, even
// with no visible change (docs/research/gui-testing.md). Page scripts are plain JS strings, as the
// tests have no DOM types.
import type { Page } from "playwright-core";
import { sideBar } from "./selectors.ts";

const rowsQuery = `document.querySelector("${sideBar.replaceAll("\\", "\\\\")} .monaco-list-rows")`;
const watched = "{ childList: true, characterData: true, subtree: true }";

// Resolves once the rows have had no change for `quietMs`: with the ms it waited, -1 when that
// wasn't reached in 5 s, -2 when there is no tree.
export function waitForQuietTree(page: Page, quietMs: number): Promise<number> {
  return page.evaluate<number>(`new Promise((resolve) => {
    const rows = ${rowsQuery};
    if (!rows) return resolve(-2);
    const started = Date.now();
    let quiet;
    let limit;
    const done = (waited) => {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(limit);
      resolve(waited);
    };
    const restart = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => done(Date.now() - started), ${quietMs});
    };
    const observer = new MutationObserver(restart);
    observer.observe(rows, ${watched});
    restart();
    limit = setTimeout(() => done(-1), 5000);
  })`);
}

// The number of changes to the rows in the next `ms`; -1 when there is no tree. Started before a
// file write, it is watching in time: the sidebar reads a change 100 ms after it at the earliest.
export function countTreeChanges(page: Page, ms: number): Promise<number> {
  return page.evaluate<number>(`new Promise((resolve) => {
    const rows = ${rowsQuery};
    if (!rows) return resolve(-1);
    let changes = 0;
    const observer = new MutationObserver((records) => (changes += records.length));
    observer.observe(rows, ${watched});
    setTimeout(() => {
      observer.disconnect();
      resolve(changes);
    }, ${ms});
  })`);
}
