import test from "node:test";
import assert from "node:assert/strict";
import { createTadreeBoxStateManager } from "../src/state/store.js";
import { UnsupportedSchemaVersionError } from "../src/state/migrations.js";

const plain = value => JSON.parse(JSON.stringify(value));

function makeManager({ storedValue = null, getItemError = false, setItemError = false } = {}) {
  const writes = [];
  const storage = {
    getItem() {
      if (getItemError) throw new Error("storage unavailable");
      return storedValue;
    },
    setItem(key, value) {
      if (setItemError) throw new Error("quota exceeded");
      writes.push({ key, value });
    }
  };
  let currentState;
  const manager = createTadreeBoxStateManager({
    seedPending: [{ id: "P-01" }],
    seedSama: [{ id: "S-01" }],
    seedFinding: [{ id: "F-01" }],
    seedFinal: [{ id: "FA-01" }],
    seedVendors: [{ id: "V-01", defTier: "2" }],
    seedControls: [{ id: "C-01", ev: "EV-01" }],
    validStatus: new Set(["unassessed", "implemented", "partial", "not", "na"]),
    clamp(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
      const number = Number(value);
      if (!Number.isFinite(number)) return min;
      return Math.min(max, Math.max(min, number));
    },
    storage,
    storageKey: "test-state",
    schemaVersion: 3,
    getState: () => currentState
  });
  return { manager, storage, writes, setCurrentState(value) { currentState = value; } };
}

test("default state creates a complete known shape from seed records", () => {
  const { manager } = makeManager();
  const state = manager.defaultState();
  assert.equal(state.lang, "ar");
  assert.equal(state.mode, "sandbox");
  assert.deepEqual(Object.keys(state.pend), ["P-01"]);
  assert.deepEqual(Object.keys(state.sama), ["S-01"]);
  assert.deepEqual(plain(state.fa["FA-01"]), { st: "", note: "" });
  assert.deepEqual(plain(state.ctrls["C-01"]), { st: "unassessed", just: "", ev: "EV-01" });
  assert.equal(state.vTier["V-01"], "2");
});

test("sanitization constrains values, bounds strings, and drops unknown properties", () => {
  const { manager } = makeManager();
  const clean = manager.sanitizeState({
    lang: "en", mode: "admin", simDate: "not-a-date", theme: "dark",
    missionsDone: [1, 1, 0, 15, 3],
    pend: { "P-01": { l: "5", i: 99, chk: "false" } },
    sama: { "S-01": "4" }, find: { "F-01": "x".repeat(30) },
    fa: { "FA-01": { st: "unknown", note: "n".repeat(250) } },
    vTier: { "V-01": "9" },
    ctrls: { "C-01": { st: "unknown", just: "j".repeat(300), ev: "e".repeat(30) } },
    breachAns: "b".repeat(40), finalSubmitted: "false",
    ale: { asset: "a".repeat(110), av: -1, ef: 150, aro: -1, cost: -2, red: 150 },
    unexpected: "must be discarded"
  });
  assert.equal(clean.lang, "en");
  assert.equal(clean.mode, "sandbox");
  assert.equal(clean.simDate, "2026-11-15");
  assert.deepEqual(plain(clean.missionsDone), [1, 3]);
  assert.deepEqual(plain(clean.pend["P-01"]), { l: 5, i: "", chk: true });
  assert.equal(clean.sama["S-01"], 4);
  assert.equal(clean.find["F-01"].length, 24);
  assert.deepEqual(plain(clean.fa["FA-01"]), { st: "", note: "n".repeat(240) });
  assert.equal(clean.vTier["V-01"], "2");
  assert.deepEqual(plain(clean.ctrls["C-01"]), { st: "unassessed", just: "j".repeat(240), ev: "e".repeat(20) });
  assert.equal(clean.breachAns.length, 32);
  assert.equal(clean.finalSubmitted, true);
  assert.equal(clean.ale.asset.length, 100);
  assert.equal(clean.ale.av, 0);
  assert.equal(clean.ale.ef, 100);
  assert.equal(clean.ale.aro, 0);
  assert.equal(clean.ale.cost, 0);
  assert.equal(clean.ale.red, 100);
  assert.equal("unexpected" in clean, false);
});

test("loading malformed or unavailable storage safely falls back to defaults", () => {
  const malformed = makeManager({ storedValue: "{bad json" });
  assert.equal(malformed.manager.loadState().lang, "ar");
  const unavailable = makeManager({ getItemError: true });
  assert.equal(unavailable.manager.loadState().mode, "sandbox");
});

test("loading a future schema fails safely instead of resetting data", () => {
  const future = makeManager({ storedValue: JSON.stringify({ schemaVersion: 4, lang: "en" }) });
  assert.throws(() => future.manager.loadState(), UnsupportedSchemaVersionError);
});

test("saving writes the current state with the existing schema version", () => {
  const harness = makeManager();
  harness.setCurrentState({ lang: "en", mode: "guided" });
  assert.equal(harness.manager.saveState(), true);
  assert.equal(harness.writes.length, 1);
  assert.equal(harness.writes[0].key, "test-state");
  assert.deepEqual(JSON.parse(harness.writes[0].value), {
    schemaVersion: 3, lang: "en", mode: "guided"
  });
});

test("saving remains non-throwing when browser storage is unavailable", () => {
  const harness = makeManager({ setItemError: true });
  harness.setCurrentState({ lang: "ar" });
  assert.equal(harness.manager.saveState(), false);
});
