import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { migrateState, UnsupportedSchemaVersionError } from "../src/state/migrations.js";
import { createTadreeBoxStateManager } from "../src/state/store.js";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const html = await read("index.html");
const app = await read("src/app.js");
const registryModule = await read("src/modules/regulatory.js");
const registry = JSON.parse(await read("data/regulatory-frameworks.json"));

test("application entrypoint is an external ES module and parses", () => {
  assert.match(html, /<script type="module" src="\.\/src\/app\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\.\/src\/styles\.css">/);
  assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)[^>]*>/i, "all scripts must be external");
  const result = spawnSync(process.execPath, ["--check", new URL("../src/app.js", import.meta.url).pathname], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test("regulatory registry retains required source and scope metadata", () => {
  assert.equal(registry.schemaVersion, 1);
  assert.equal(registry.product, "TadreebBox");
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(registry.sourceVerificationDate));
  assert.ok(registry.scenarioEntity?.fictional);
  assert.ok(Array.isArray(registry.frameworks) && registry.frameworks.length >= 1);
  const ids = registry.frameworks.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const item of registry.frameworks) {
    assert.ok(item.title && item.titleAr && item.type && item.typeAr && item.version);
    assert.ok(item.officialPage.startsWith("https://"));
    assert.ok(item.officialDocument.startsWith("https://"));
    assert.ok(item.scopeSummary && item.scopeSummaryAr);
    assert.equal(item.controlRecordsImported, false);
  }
});

test("regulatory UI uses the JSON registry as its only source", () => {
  assert.match(app, /await loadRegulatoryFrameworks\(bi\)/);
  assert.match(registryModule, /fetch\(/);
  assert.match(registryModule, /officialPage/);
  assert.doesNotMatch(app, /window\.TADREEBBOX_REGULATORY_FRAMEWORKS/);
});

test("mapping remains explicitly deferred", () => {
  assert.equal(registry.mapping?.status, "deferred");
  assert.equal(registry.mapping?.controlRecordsImported, 0);
  assert.deepEqual(registry.mapping?.relationships, []);
});

test("state manager persists validated state and protects future schemas", () => {
  const storage = new Map();
  const manager = createTadreeBoxStateManager({
    seedPending: [], seedSama: [], seedFinding: [], seedFinal: [], seedVendors: [], seedControls: [],
    validStatus: new Set(["unassessed", "implemented", "partial", "not", "na"]),
    clamp: (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Math.min(max, Math.max(min, Number(value) || 0)),
    storage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    storageKey: "test-state", schemaVersion: 3, getState: () => state
  });
  let state = manager.defaultState();
  state.lang = "en";
  manager.saveState();
  assert.equal(JSON.parse(storage.get("test-state")).lang, "en");
  assert.equal(manager.loadState().lang, "en");
  storage.set("test-state", JSON.stringify({ schemaVersion: 4 }));
  assert.throws(() => manager.loadState(), UnsupportedSchemaVersionError);
});

test("migration upgrades legacy metadata and rejects future versions", () => {
  assert.deepEqual(migrateState({ schemaVersion: 2, lang: "ar" }, 3), { schemaVersion: 3, lang: "ar" });
  assert.throws(() => migrateState({ schemaVersion: 4 }, 3), UnsupportedSchemaVersionError);
});

test("core app safeguards and navigation controls remain", () => {
  assert.match(app, /const STORAGE_KEY\s*=\s*"grc_controlroom_sim_v3"/);
  assert.match(app, /const SCHEMA_VERSION\s*=\s*3/);
  assert.match(app, /f\.size\s*>\s*1048576/);
  assert.match(html, /id="langBtn"/);
  assert.match(html, /id="themeToggle"/);
  assert.match(html, /id="viewRoot"/);
});

test("CSP blocks inline JavaScript and permits same-origin module loading", () => {
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src 'self'/);
  assert.doesNotMatch(html, /script-src[^"]*unsafe-inline/);
});
