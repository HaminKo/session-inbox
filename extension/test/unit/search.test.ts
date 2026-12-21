// Unit tests for Search Sessions…'s items (to-do #46). Plain Node, no VS Code: `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StatusProject } from "../../src/projectLook.ts";
import { searchItems } from "../../src/search.ts";
import type { SessionStatus } from "../../src/statusFolder.ts";

const now = new Date(2026, 11, 20, 12, 0).getTime();
const minute = 60_000;

function status(id: string, state: SessionStatus["state"], extra: Partial<SessionStatus> = {}): SessionStatus {
  return { session_id: id, state, folder: `demo-${id}`, project_dir: `C:\\work\\demo-${id}`, ...extra };
}

const noStatus = (): undefined => undefined;

void test("one item per chat in the sidebar's state order, then one per project", () => {
  const items = searchItems(
    [status("a", "working"), status("b", "open"), status("c", "waiting"), status("d", "done")],
    [],
    [],
    noStatus,
    now,
  );
  assert.deepEqual(
    items.map((item) => [item.label, item.description.split(" · ")[0], item.target.kind]),
    [
      ["demo-c", "Waiting", "session"],
      ["demo-d", "Done", "session"],
      ["demo-a", "Working", "session"],
      ["demo-b", "Open", "session"],
      ["demo-a", "Project", "project"],
      ["demo-b", "Project", "project"],
      ["demo-c", "Project", "project"],
      ["demo-d", "Project", "project"],
    ],
  );
});

void test("a chat's item has its state, worktree and age, and its message on the second line", () => {
  const [item] = searchItems(
    [status("a", "done", { worktree: true, timestamp: new Date(now - 12 * minute).toISOString(), message: "Tests  pass,\nready" })],
    [],
    [],
    noStatus,
    now,
  );
  assert.equal(item?.description, "Done · worktree · 12 min");
  assert.equal(item?.detail, "Tests pass, ready");
});

void test("a chat marked for later says Later once; a parked project's done chat says Parked", () => {
  const parked: StatusProject[] = [{ label: "demo-p", status: "On hold", folder: undefined, color: undefined }];
  const items = searchItems(
    [status("l", "done", { later: true }), status("p", "done")],
    parked,
    [],
    (label) => (label === "demo-p" ? "On hold" : undefined),
    now,
  );
  const chats = items.filter((item) => item.target.kind === "session");
  assert.deepEqual(
    chats.map((item) => [item.label, item.description]),
    [
      ["demo-l", "Later"],
      ["demo-p · On hold", "Parked"],
    ],
  );
});

void test("projects follow the project order, with their counts; a closed one is a closed project", () => {
  const closed: StatusProject = { label: "shelved", status: "Paused", folder: "C:\\work\\shelved", color: undefined };
  const items = searchItems(
    [status("a", "waiting"), status("a2", "done", { folder: "demo-a", project_dir: "C:\\work\\demo-a" }), status("b", "working")],
    [closed],
    ["demo-b", "shelved"],
    (label) => (label === "shelved" ? "Paused" : undefined),
    now,
  );
  const projects = items.filter((item) => item.target.kind !== "session");
  assert.deepEqual(
    projects.map((item) => [item.label, item.description]),
    [
      ["demo-b", "Project · 1 working"],
      ["shelved · Paused", "Closed project"],
      ["demo-a", "Project · 1 waiting · 1 done"],
    ],
  );
  const target = projects[2]?.target;
  assert.equal(target?.kind === "project" ? target.folder : undefined, "C:\\work\\demo-a");
  assert.deepEqual(projects[1]?.target, { kind: "closed", project: closed });
});

void test("no statuses and no parked projects give no items", () => {
  assert.deepEqual(searchItems([], [], [], noStatus, now), []);
});

void test("same-named folders show their parent folder in brackets, on chats and projects (to-do #48)", () => {
  const items = searchItems(
    [
      status("m", "done", { folder: "x", project_dir: "C:\\work\\repo\\x" }),
      status("l", "done", { folder: "x", project_dir: "C:\\work\\repo-lane\\x" }),
    ],
    [],
    [],
    (label) => (label === "x" ? "On hold" : undefined),
    now,
  );
  assert.deepEqual(
    items.map((item) => item.label),
    ["x (repo) · On hold", "x (repo-lane) · On hold", "x (repo) · On hold", "x (repo-lane) · On hold"],
  );
});

// To-do #50.
void test("a project's own name is its label; its folder name goes in the description, so both find it", () => {
  const items = searchItems([status("a", "done"), status("b", "done")], [], [], noStatus, now, { "demo-a": { name: "Alpha" } });
  assert.deepEqual(
    items.map((item) => [item.label, item.description]),
    [
      ["Alpha", "Done · demo-a"],
      ["demo-b", "Done"],
      ["Alpha", "Project · demo-a · 1 done"],
      ["demo-b", "Project · 1 done"],
    ],
  );
});
