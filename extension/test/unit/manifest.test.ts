// Unit tests for rules on the extension's manifest (package.json). Plain Node: `npm test`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

interface MenuItem {
  command: string;
  when?: string;
}

const manifest = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "package.json"), "utf8")) as {
  contributes: { menus: Record<string, MenuItem[]> };
};

// A `config.` key in a row menu makes VS Code re-render every sidebar row on each default
// configuration change, which comes a few times at startup and whenever VS Code or an extension
// adds settings (to-do #43, docs/research/gui-testing.md). A row's state goes in its contextValue.
void test("the sidebar rows' menus read no setting", () => {
  const items = manifest.contributes.menus["view/item/context"] ?? [];
  assert.ok(items.length > 0, "no row menus found");
  for (const { command, when = "" } of items) assert.doesNotMatch(when, /\bconfig\./, command);
});
