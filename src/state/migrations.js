/**
 * Version gate for persisted browser state.
 * sanitizeState remains responsible for rebuilding the supported state shape.
 * No structural migrations are required between the currently supported versions.
 */
export function migrateState(raw, currentVersion) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const sourceVersion = Number.isInteger(raw.schemaVersion) ? raw.schemaVersion : 1;
  if (sourceVersion > currentVersion) {
    throw new Error(`Saved data schema ${sourceVersion} is newer than this app supports (${currentVersion}).`);
  }
  return { ...raw, schemaVersion: currentVersion };
}
