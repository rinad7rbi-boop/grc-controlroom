import { migrateState } from "./migrations.js";

export function loadPersistedState({ storage, storageKey, schemaVersion, defaultState, sanitizeState }) {
  let raw;
  try {
    raw = storage.getItem(storageKey);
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
  return sanitizeState(migrateState(parsed, schemaVersion));
}

export function savePersistedState({ storage, storageKey, schemaVersion, getState }) {
  try {
    storage.setItem(storageKey, JSON.stringify({ schemaVersion, ...getState() }));
    return true;
  } catch {
    return false;
  }
}
