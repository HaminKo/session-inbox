// The right-click commands of the dividers between project headers (to-do #42): add one above a
// project header, rename, colour or remove one. Each writes `sessionInbox.projectOrder` (projectOrder.ts),
// whose change event redraws every window.
import * as vscode from "vscode";
import { isDivider, recoloredDivider, renamedDivider, withDivider, withDividerAtEnd, withoutDivider, type OrderEntry } from "./projectOrder.ts";
import { pickColor } from "./projectStatus.ts";
import { projectOrder, updateProjectOrder } from "./projectSetting.ts";
import type { Node } from "./sidebar.ts";

// Add Divider Above… on a project header. `shown` gives the headers as they are when the text is
// typed (Sidebar.shownProjects), as the whole order shown is saved with the divider.
export async function addDivider(node: Node, shown: () => readonly string[]): Promise<void> {
  if (node.kind !== "group" || node.by !== "project") return;
  const { label } = node.group;
  const text = await askText(`Divider above ${label}`, "");
  if (text === undefined) return;
  // Its order key: one copy of same-named folders gets the divider above it alone (to-do #50).
  const order = withDivider(projectOrder(), shown(), node.group.key, text);
  if (order) await updateProjectOrder(order);
  else void vscode.window.showInformationMessage(`Session Inbox: ${label} is no longer listed, so no divider was added.`);
}

// Add Divider… in the sidebar's … menu: the divider goes last, to be dragged into place.
export async function addDividerAtEnd(shown: () => readonly string[]): Promise<void> {
  const text = await askText("Add divider", "");
  if (text !== undefined) await updateProjectOrder(withDividerAtEnd(projectOrder(), shown(), text));
}

// Rename Divider…: the input box starts with its text; its colour stays.
export async function renameDivider(node: Node): Promise<void> {
  if (node.kind !== "divider") return;
  const text = await askText(`Rename divider ${node.divider.text}`, node.divider.text);
  if (text !== undefined && text !== node.divider.text) await write(renamedDivider(projectOrder(), node.divider, text));
}

// Set Divider Color…: the colours a project status offers, for its text and lines. The current one
// as saved, so one typed by hand that isn't drawn (a hex code) is shown and can be taken away.
export async function pickDividerColor(node: Node): Promise<void> {
  if (node.kind !== "divider") return;
  const order = projectOrder();
  const saved = order.filter(isDivider)[node.divider.index];
  const current = saved?.divider === node.divider.text ? saved.color : node.divider.color;
  const picked = await pickColor(current, `Color for divider ${node.divider.text}`);
  if (picked && picked.color !== current) await write(recoloredDivider(order, node.divider, picked.color));
}

// Remove Divider: no confirmation, as it is quickly added again.
export async function removeDivider(node: Node): Promise<void> {
  if (node.kind === "divider") await write(withoutDivider(projectOrder(), node.divider));
}

// The text without spaces around it; undefined when the box was closed with Escape.
async function askText(title: string, value: string): Promise<string | undefined> {
  const text = await vscode.window.showInputBox({
    title,
    value,
    prompt: "The divider's text, e.g. Work",
    validateInput: (input) => (input.trim() === "" ? "Type a text for the divider." : undefined),
  });
  return text?.trim();
}

// Undefined: the divider isn't where its row said (another window changed the dividers).
async function write(order: OrderEntry[] | undefined): Promise<void> {
  if (order) await updateProjectOrder(order);
  else void vscode.window.showInformationMessage("Session Inbox: the dividers changed meanwhile, so nothing was done. Try again.");
}
