// Starts a pinned VS Code with only this extension loaded, and returns its window for Playwright.
// Everything it writes (user data, extensions dir) goes to a temp folder; the VS Code download is
// cached in extension/.vscode-test/ (gitignored).
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { downloadAndUnzipVSCode } from "@vscode/test-electron";
import { _electron, type ElectronApplication, type Page } from "playwright-core";
import { installHooks } from "../../src/installHooks.ts";

// Pinned so the test doesn't re-download ~350 MB after every VS Code release; bump by hand.
export const VSCODE_VERSION = "1.144.0";

const extensionDir = resolve(import.meta.dirname, "..", "..");

// How long a test VS Code gets to close before it is killed (to-do #34).
export const CLOSE_LIMIT_MS = 15_000;

// Closes VS Code; if that takes longer than `limitMs`, kills its process tree, warns, and returns
// false. A stuck close once held a run for hours (docs/research/gui-testing.md); the tests had
// passed, so a kill only warns.
export async function closeWithin(
  app: Pick<ElectronApplication, "close" | "process" | "windows">,
  limitMs = CLOSE_LIMIT_MS,
): Promise<boolean> {
  const closed = app.close().then(() => true);
  closed.catch(() => undefined); // a close that fails after the limit is no unhandled rejection
  if (await withinTime(closed, limitMs, false)) return true;
  const titles = await withinTime(
    Promise.all(app.windows().map((page) => page.title().catch(() => "?"))),
    2_000,
    ["(no answer)"],
  );
  const main = app.process();
  let outcome = "its main process had ended by then (a late close, or a child process held on).";
  if (main.exitCode === null && main.signalCode === null) {
    const kill = main.pid
      ? spawnSync("taskkill", ["/PID", String(main.pid), "/T", "/F"], { windowsHide: true, timeout: 10_000 })
      : undefined;
    outcome =
      kill && !kill.error && kill.status === 0
        ? `killed its process tree (pid ${main.pid}).`
        : `couldn't kill it (pid ${main.pid ?? "unknown"}: ${String(kill?.error ?? kill?.stderr ?? "no pid").trim()}).`;
  }
  console.warn(
    `WARNING: VS Code didn't close within ${limitMs / 1000} s; ${outcome}` +
      ` Windows: ${titles.map((title) => JSON.stringify(title)).join(", ") || "none"}.` +
      " Note it in docs/research/gui-testing.md.",
  );
  return false;
}

// `promise`, or `fallback` if it hasn't settled within `ms`.
async function withinTime<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<T>((resolve) => (timer = setTimeout(() => resolve(fallback), ms)));
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

export interface VsCode {
  app: ElectronApplication;
  window: Page;
  // The user settings.json; VS Code picks up a change to it while running.
  settingsFile: string;
  close: () => Promise<void>;
}

// `extraEnv` is added to VS Code's environment, e.g. SESSION_INBOX_STATUS_DIR for a temp status folder.
// `folder`, if given, is opened in the window (by default it has none). `extensions` are more
// extension folders to load next to this one, e.g. test/gui/fake-claude. `settings` go into the
// user settings.json before start.
export async function launchVsCode(
  extraEnv: Record<string, string> = {},
  folder?: string,
  extensions: readonly string[] = [],
  settings: Record<string, unknown> = {},
): Promise<VsCode> {
  const executablePath = await downloadAndUnzipVSCode({
    version: VSCODE_VERSION,
    cachePath: join(extensionDir, ".vscode-test"),
  });
  const tempDir = mkdtempSync(join(tmpdir(), "session-inbox-gui-"));
  // A stand-in ~/.claude/ with the bundled hook installed (test:gui compiles first), so no test
  // window shows the hooks warning or reads the real one; a test of the warning passes its own.
  const claudeDir = join(tempDir, "claude");
  const settingsFile = join(tempDir, "user-data", "User", "settings.json");
  mkdirSync(join(settingsFile, ".."), { recursive: true });
  writeFileSync(settingsFile, JSON.stringify(settings));
  if (!extraEnv.SESSION_INBOX_CLAUDE_DIR) installHooks(join(extensionDir, "dist", "session-status.ps1"), claudeDir);
  // A shell inside VS Code inherits ELECTRON_RUN_AS_NODE=1, which makes Code.exe start as plain
  // Node and reject every VS Code flag ("bad option").
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        (entry): entry is [string, string] => entry[0] !== "ELECTRON_RUN_AS_NODE" && entry[1] !== undefined,
      ),
    ),
    // A sample chat past the re-notify threshold must never start the real notify.ps1.
    SESSION_INBOX_NOTIFY_SCRIPT: join(tempDir, "no-notify.ps1"),
    SESSION_INBOX_CLAUDE_DIR: claudeDir,
    ...extraEnv,
  };
  // After a kill a process may hold a file a moment longer: then a leftover only warns.
  const removeTemp = (failOnError: boolean) => {
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      if (failOnError) throw error;
      console.warn(`WARNING: couldn't remove the test's temp folder ${tempDir}: ${String(error)}`);
    }
  };
  let app: ElectronApplication | undefined;
  try {
    app = await _electron.launch({
      executablePath,
      env,
      args: [
        "--disable-extensions",
        `--extensionDevelopmentPath=${extensionDir}`,
        ...extensions.map((dir) => `--extensionDevelopmentPath=${dir}`),
        `--user-data-dir=${join(tempDir, "user-data")}`,
        `--extensions-dir=${join(tempDir, "extensions")}`,
        "--skip-welcome",
        "--skip-release-notes",
        "--disable-workspace-trust",
        "--new-window",
        ...(folder ? [folder] : []),
      ],
    });
    const window = await app.firstWindow();
    await window.waitForSelector(".monaco-workbench", { timeout: 30_000 });
    const started = app;
    return {
      app: started,
      window,
      settingsFile,
      close: async () => {
        let closedInTime = false;
        try {
          closedInTime = await closeWithin(started);
        } finally {
          removeTemp(closedInTime);
        }
      },
    };
  } catch (error) {
    // Don't leave a VS Code window or temp profile behind when startup fails.
    if (app) await closeWithin(app).catch(() => undefined);
    removeTemp(false);
    throw error;
  }
}
