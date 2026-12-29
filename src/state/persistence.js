export function readPersistedState({ storageKey, defaultState, sanitizeState }) {
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    return raw ? sanitizeState(JSON.parse(raw)) : defaultState();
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
