import { migrateState } from "./migrations.js";

export function readPersistedState({ storageKey, defaultState, sanitizeState, schemaVersion }) {
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    return raw ? sanitizeState(migrateState(JSON.parse(raw), schemaVersion)) : defaultState();
  } catch {
    return defaultState();
  }
}

export function writePersistedState({ storageKey, schemaVersion, state }) {
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify({ schemaVersion, ...state }));
    return true;
  } catch {
    return false;
  }
}
