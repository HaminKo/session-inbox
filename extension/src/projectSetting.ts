// The user settings `sessionInbox.projects` (projectLook.ts reads its entries) and
// `sessionInbox.projectOrder` (projectOrder.ts): read them, and write them back with one change. User
// settings, so every window sees a change at once (`onDidChangeConfiguration`) and they outlive the
// windows (docs/decisions.md 2026-11-02).
import * as vscode from "vscode";
import { orderNames } from "./projectOrder.ts";

const section = "sessionInbox";
const key = "projects";
const orderKey = "projectOrder";
// For `ConfigurationChangeEvent.affectsConfiguration`.
export const projectsSetting = `${section}.${key}`;
export const projectOrderSetting = `${section}.${orderKey}`;

export function projectLooks(): unknown {
  return vscode.workspace.getConfiguration(section).get(key);
}

export function projectOrder(): string[] {
  return orderNames(vscode.workspace.getConfiguration(section).get(orderKey));
}

// Writes `change(current setting)`; `what` names it in the error, e.g. "the icon".
export async function updateProjects(change: (looks: unknown) => Record<string, unknown>, what: string): Promise<void> {
  await update(key, change, what);
}

// Writes the project order; undefined removes the setting (back to A-Z).
export async function updateProjectOrder(order: readonly string[] | undefined): Promise<void> {
  await update(orderKey, () => order, "the project order");
}

async function update(name: string, change: (current: unknown) => unknown, what: string): Promise<void> {
  const config = vscode.workspace.getConfiguration(section);
  try {
    await config.update(name, change(config.get(name)), vscode.ConfigurationTarget.Global);
  } catch (error) {
    // E.g. settings.json has a syntax error or unsaved changes.
    void vscode.window.showErrorMessage(`Couldn't save ${what} to your user settings: ${String(error)}`);
  }
}
