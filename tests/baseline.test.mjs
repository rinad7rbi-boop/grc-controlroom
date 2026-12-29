import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createStore } from "../src/state/store.js";
import { migrateState, UnsupportedSchemaVersionError } from "../src/state/migrations.js";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const html = await read("index.html");
const app = await read("src/app.js");
const regulatoryModule = await read("src/modules/regulatory.js");
const registry = JSON.parse(await read("data/regulatory-frameworks.json", "utf8"));

test("application entrypoint is an external ES module and parses", () => {
  assert.match(html, /<script type="module" src="\.\/src\/app\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\.\/src\/styles\.css">/);
  assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)[^>]*>/i, "all scripts must be external");
  const result = spawnSync(process.execPath, ["--check", new URL("../src/app.js", import.meta.url).pathname], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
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
    assert.ok(framework.officialPage.startsWith("https://"), framework.id + ": officialPage must use HTTPS");
    assert.ok(framework.officialDocument.startsWith("https://"), framework.id + ": officialDocument must use HTTPS");
    assert.ok(framework.verifiedOn, framework.id + ": verifiedOn is required");
    assert.equal(framework.controlRecordsImported, false, framework.id + ": control import remains deferred");
  }
});

test("regulatory UI consumes the JSON registry through a view-model adapter", () => {
  assert.match(app, /await loadRegulatoryFrameworks\(bi\)/);
  assert.match(regulatoryModule, /fetch\(/);
  assert.match(regulatoryModule, /officialPage/);
  assert.doesNotMatch(app, /window\.TADREEBBOX_REGULATORY_FRAMEWORKS/);
});

test("control mapping remains explicitly deferred", () => {
  assert.equal(registry.mapping?.status, "deferred");
  assert.equal(registry.mapping?.controlRecordsImported, 0);
  assert.deepEqual(registry.mapping?.relationships, []);
});

test("state persistence and replacement use dedicated state modules", () => {
  assert.match(app, /function sanitizeState\s*\(/);
  assert.match(app, /function loadState\s*\(/);
  assert.match(app, /function saveState\s*\(/);
  assert.match(app, /store\.setState\(/);
  assert.match(app, /f\.size\s*>\s*1048576/, "JSON import must remain capped at 1 MiB");
  assert.match(app, /const STORAGE_KEY\s*=\s*"grc_controlroom_sim_v3"/);
  assert.match(app, /const SCHEMA_VERSION\s*=\s*3/);
});

test("core navigation and language controls remain in the document shell", () => {
  assert.match(html, /id="langBtn"/);
  assert.match(html, /id="themeToggle"/);
  assert.match(html, /id="viewRoot"/);
});

test("content security policy no longer permits inline JavaScript", () => {
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /script-src[^"]*unsafe-inline/);
});

test("state store replaces state and notifies subscribers", () => {
  const store = createStore({ value: 1 });
  let observed = 0;
  const unsubscribe = store.subscribe(state => { observed = state.value; });
  store.setState({ value: 2 });
  assert.equal(store.getState().value, 2);
  assert.equal(observed, 2);
  unsubscribe();
  store.setState({ value: 3 });
  assert.equal(observed, 2);
});

test("state migration upgrades legacy metadata and rejects future schemas", () => {
  assert.deepEqual(migrateState({ schemaVersion: 2, lang: "ar" }, 3), { schemaVersion: 3, lang: "ar" });
  assert.throws(() => migrateState({ schemaVersion: 4 }, 3), UnsupportedSchemaVersionError);
});
