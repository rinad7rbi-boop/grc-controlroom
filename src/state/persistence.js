import { migrateState } from "./migrations.js";

export function readPersistedState({ storageKey, defaultState, sanitizeState, schemaVersion }) {
  let raw;
  try {
    raw = globalThis.localStorage.getItem(storageKey);
  } catch {
    return defaultState();
  }
  if (!raw) return defaultState();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaultState();
  }
  // Keep unsupported future versions visible to the caller; do not silently reset them.
  return sanitizeState(migrateState(parsed, schemaVersion));
}

export function writePersistedState({ storageKey, schemaVersion, state }) {
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify({ schemaVersion, ...state }));
    return true;
  } catch {
    return false;
  }
}
