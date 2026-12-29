import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const registryText = await readFile(new URL("../data/regulatory-frameworks.json", import.meta.url), "utf8");

function inlineScripts(source) {
  return [...source.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/gi)]
    .map((match) => match[1])
    .filter((script) => script.trim().length > 0);
}

test("application document has the expected shell and core interaction targets", () => {
  for (const id of [
    "sidebar", "viewRoot", "globalSearch", "langBtn", "modeToggle",
    "themeToggle", "importBtn", "exportBtn", "resetBtn", "modalBackdrop"
  ]) {
    assert.match(html, new RegExp('id="' + id + '"'), `Missing app element: ${id}`);
  }
});

test("inline application JavaScript parses without syntax errors", () => {
  const scripts = inlineScripts(html);
  assert.ok(scripts.length > 0, "Expected at least one inline application script");
  for (const [index, script] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(script), `Inline script ${index + 1} must parse`);
  }
});

test("state safety and import guardrails remain present", () => {
  assert.match(html, /function\\s+sanitizeState\\s*\\(/);
  assert.match(html, /function\\s+loadState\\s*\\(/);
  assert.match(html, /function\\s+saveState\\s*\\(/);
  assert.match(html, /f\\.size\\s*>\\s*1048576/);
  assert.match(html, /function\\s+esc\\s*\\(/);
});

test("regulatory registry is valid JSON and preserves the project boundary", () => {
  const registry = JSON.parse(registryText);
  assert.equal(registry.product, "TadreebBox");
  assert.equal(registry.schemaVersion, 1);
  assert.ok(Array.isArray(registry.frameworks));
  assert.deepEqual(
    registry.frameworks.map((framework) => framework.acronym).sort(),
    ["CCC-2:2024", "ECC-2:2024", "PDPL", "SAMA CSF"].sort()
  );
  assert.equal(registry.mapping.status, "deferred");
  assert.equal(registry.mapping.controlRecordsImported, 0);
  assert.ok(registry.frameworks.every((framework) => framework.controlRecordsImported === false));
});
