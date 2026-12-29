import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const registry = JSON.parse(await readFile(new URL("../data/regulatory-frameworks.json", import.meta.url), "utf8"));

test("inline application JavaScript parses without syntax errors", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, "expected at least one inline script");
  for (const [index, match] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(match[1], { filename: "index.html:inline-script-" + (index + 1) }));
  }
});

test("regulatory registry has the expected top-level contract", () => {
  assert.equal(registry.schemaVersion, 1);
  assert.equal(registry.product, "TadreebBox");
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(registry.sourceVerificationDate));
  assert.ok(registry.scenarioEntity?.fictional, "scenario entity must remain explicitly fictional");
  assert.ok(Array.isArray(registry.frameworks));
  assert.ok(registry.frameworks.length >= 1);
});

test("framework records have unique IDs and required source metadata", () => {
  const ids = registry.frameworks.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length, "framework IDs must be unique");
  for (const framework of registry.frameworks) {
    assert.ok(framework.id && framework.acronym && framework.authority, "framework identity fields are required");
    assert.ok(framework.title && framework.version, framework.id + ": title and version are required");
    assert.ok(/^https:\/\//.test(framework.officialPage), framework.id + ": officialPage must use HTTPS");
    assert.ok(/^https:\/\//.test(framework.officialDocument), framework.id + ": officialDocument must use HTTPS");
    assert.ok(framework.verifiedOn, framework.id + ": verifiedOn is required");
    assert.equal(framework.controlRecordsImported, false, framework.id + ": control import remains deferred");
  }
});

test("control mapping remains explicitly deferred", () => {
  assert.equal(registry.mapping?.status, "deferred");
  assert.equal(registry.mapping?.controlRecordsImported, 0);
  assert.deepEqual(registry.mapping?.relationships, []);
});

test("core app safety and persistence contracts remain present", () => {
  assert.match(html, /const STORAGE_KEY\s*=\s*"grc_controlroom_sim_v3"/);
  assert.match(html, /const SCHEMA_VERSION\s*=\s*3/);
  assert.match(html, /window\.createTadreeBoxStateManager/);
  assert.match(html, /const \{ defaultState, sanitizeState, loadState, saveState \} = stateManager;/);
  assert.match(html, /<script src="assets\/js\/state-manager\.js"><\/script>/);
  assert.match(html, /script-src 'self' 'unsafe-inline'/, "CSP must permit the same-origin generated scripts");
  assert.match(html, /f\.size\s*>\s*1048576/, "JSON import must remain capped at 1 MiB");
  assert.match(html, /id="langBtn"/, "language toggle must remain available");
  assert.match(html, /id="themeToggle"/, "theme toggle must remain available");
  assert.match(html, /id="viewRoot"/, "main view mount point must remain available");
});

test("the app consumes the generated registry instead of maintaining a second copy", async () => {
  const generated = await readFile(new URL("../data/regulatory-frameworks.js", import.meta.url), "utf8");
  assert.match(html, /<script src="data\/regulatory-frameworks\.js"><\/script>/);
  assert.match(html, /const REGULATORY_FRAMEWORKS = window\.TADREEBBOX_REGULATORY_FRAMEWORKS;/);
  assert.doesNotMatch(html, /const REGULATORY_FRAMEWORKS = \[\s*\{/);
  assert.match(generated, /window\.TADREEBBOX_REGULATORY_FRAMEWORKS = \[/);
  assert.match(generated, /"SAMA CSF"/);
});
