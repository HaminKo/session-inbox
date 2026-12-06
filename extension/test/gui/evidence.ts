// Evidence for a GUI test that fails now and then (to-do #38): a timeline of the test's own steps
// and of what the window saw (focus, keys, mouse buttons, menus, quick inputs, toasts, tree
// redraws), and on a failure a PNG of the window and its state. Printed only for a failed test.
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ElectronApplication, Page } from "playwright-core";

export const failureDir = join(tmpdir(), "session-inbox-gui-failures");

// The part of Electron's main-process module used here (no Electron types in this project).
interface ElectronWindows {
  BrowserWindow: { getAllWindows(): { isMinimized(): boolean; isFocused(): boolean; isVisible(): boolean }[] };
}

// Runs in the window. Plain JS in a string: the tests have no DOM types. A typed character is
// logged without which one (it could be anyone's typing); keys with Ctrl/Alt and named keys are.
// Kept light (a poll every 100 ms, an observer on the sidebar only), so it changes the timing it
// watches as little as it can.
const watchScript = `(() => {
  if (globalThis.__guiEvidence) return;
  const log = (globalThis.__guiEvidence = []);
  const add = (text, at = Date.now()) => {
    log.push([at, text]);
    if (log.length > 5000) log.splice(0, 1000);
  };
  addEventListener("focus", () => add("window got focus"));
  addEventListener("blur", () => add("window lost focus"));
  addEventListener("keydown", (event) => {
    const mods = [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Meta"].filter(Boolean);
    const plain = event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey;
    add("key " + [...mods, plain ? "(a character)" : event.key].join("+"));
  }, true);
  addEventListener("mousedown", (event) => add("mouse button " + event.button + " down at " + event.clientX + "," + event.clientY), true);
  const shown = (element) => element && element.getClientRects().length > 0;
  const text = (element) => (element ? element.textContent.trim() : "");
  let state = "";
  setInterval(() => {
    const parts = [];
    const menu = [...document.querySelectorAll(".context-view .action-label")].filter(shown).map((e) => e.getAttribute("aria-label"));
    if (menu.length) parts.push("menu [" + menu.join(", ") + "]");
    const quick = document.querySelector(".quick-input-widget");
    if (shown(quick)) {
      const input = quick.querySelector("input");
      const first = [...quick.querySelectorAll(".monaco-list-row")].filter(shown)[0];
      parts.push("quick input [title " + JSON.stringify(text(quick.querySelector(".quick-input-title"))) +
        ", placeholder " + JSON.stringify(input ? input.placeholder : "") +
        ", first row " + JSON.stringify(first ? first.getAttribute("aria-label") : "") + "]");
    }
    const toasts = [...document.querySelectorAll(".notifications-toasts .notification-list-item-message")].filter(shown).map(text);
    if (toasts.length) parts.push("toasts " + JSON.stringify(toasts));
    const now = parts.join("; ") || "nothing open";
    if (now !== state) add((state = now));
  }, 100);
  // DOM changes in the sidebar's tree, one line per burst, at the time of its first change.
  let changes = 0;
  let first;
  new MutationObserver((records) => {
    for (const record of records) {
      const element = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (element && element.closest(".monaco-list-rows")) changes++;
    }
    if (changes && first === undefined) {
      first = Date.now();
      setTimeout(() => {
        add("tree rows changed (" + changes + " DOM changes)", first);
        changes = 0;
        first = undefined;
      }, 50);
    }
  }).observe(document.querySelector("#workbench\\\\.parts\\\\.sidebar") || document.body, { childList: true, characterData: true, subtree: true });
})()`;

export class Evidence {
  private readonly app: ElectronApplication;
  private readonly page: Page;
  private readonly steps: [number, string][] = [];
  private started = Date.now();

  constructor(app: ElectronApplication, page: Page) {
    this.app = app;
    this.page = page;
  }

  // Starts watching the window; once, after launch.
  async watch(): Promise<void> {
    await this.page.evaluate(watchScript);
  }

  // Marks the start of a test: the timeline starts over here.
  async start(test: string): Promise<void> {
    this.started = Date.now();
    this.steps.length = 0;
    await this.page.evaluate("globalThis.__guiEvidence && (globalThis.__guiEvidence.length = 0)");
    this.note(`test start: ${test}`);
  }

  // A step of the test, for the timeline.
  note(text: string): void {
    this.steps.push([Date.now(), `step: ${text}`]);
  }

  // Saves a PNG of the window and prints the window's state and the timeline since the test
  // started, with `extra` lines. Called after the test's `finally`, so the picture can be a moment
  // later than the failure; the timeline goes on to the end.
  async report(test: string, file: string, extra: readonly string[] = []): Promise<void> {
    const lines = [`FAILED "${test}" (${file}); started ${clock(this.started)} local time.`];
    mkdirSync(failureDir, { recursive: true });
    const png = join(failureDir, `${stamp(this.started)}-${file.replace(/\.gui\.ts$/, "")}-${slug(test)}.png`);
    try {
      await this.page.screenshot({ path: png, timeout: 5_000 });
      lines.push(`Picture: ${png}`);
    } catch (error) {
      lines.push(`No picture: ${String(error)}`);
    }
    // From Electron: the page's own visibilityState stays "visible" even when minimized (measured).
    const windows: string[] = await this.app
      .evaluate(({ BrowserWindow }: ElectronWindows) =>
        BrowserWindow.getAllWindows().map((w) => `minimized ${w.isMinimized()}, focused ${w.isFocused()}, visible ${w.isVisible()}`),
      )
      .catch((error: unknown) => [`unreadable (${String(error)})`]);
    lines.push(...windows.map((state, index) => `Window ${index + 1} now: ${state}.`));
    const log = await this.page
      .evaluate("globalThis.__guiEvidence ?? []")
      .then((value) => value as [number, string][])
      .catch((error: unknown): [number, string][] => [[Date.now(), `(window log unreadable: ${String(error)})`]]);
    lines.push(...extra, "Timeline (s after the start):");
    const events = [...this.steps, ...log].filter(([at]) => at >= this.started).sort((a, b) => a[0] - b[0]);
    for (const [at, text] of events) lines.push(`  ${((at - this.started) / 1000).toFixed(3).padStart(7)}  ${text}`);
    console.log(lines.join("\n"));
  }
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-GB", { hour12: false }) + `.${String(ms % 1000).padStart(3, "0")}`;
}

// 20261204-142501 in local time, for file names that sort by time.
function stamp(ms: number): string {
  const date = new Date(ms);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}
