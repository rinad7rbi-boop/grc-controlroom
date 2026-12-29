export class UnsupportedSchemaVersionError extends Error {
  constructor(sourceVersion, currentVersion) {
    super(`Saved data schema ${sourceVersion} is newer than this app supports (${currentVersion}).`);
    this.name = "UnsupportedSchemaVersionError";
    this.sourceVersion = sourceVersion;
    this.currentVersion = currentVersion;
  }
}

/**
 * Version gate for persisted browser state.
 * sanitizeState remains responsible for rebuilding the supported state shape.
 * No structural migrations are required between the currently supported versions.
 */
export function migrateState(raw, currentVersion) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const sourceVersion = Number.isInteger(raw.schemaVersion) ? raw.schemaVersion : 1;
  if (sourceVersion > currentVersion) {
    throw new UnsupportedSchemaVersionError(sourceVersion, currentVersion);
  }
  return { ...raw, schemaVersion: currentVersion };
}
