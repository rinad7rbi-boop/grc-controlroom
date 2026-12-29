# Source architecture

The browser application now uses native JavaScript ES modules and an external stylesheet. No bundler or framework is required.

- `app.js`: application entrypoint and current UI orchestration.
- `styles.css`: extracted application stylesheet.
- `state/store.js`: in-memory state container.
- `state/persistence.js`: defensive localStorage read/write adapter.
- `state/migrations.js`: persisted schema-version compatibility boundary.
- `modules/regulatory.js`: loads the authoritative JSON registry and adapts it for the existing views.
- `components/`, `services/`, and `utils/`: reserved for incremental extraction of reusable UI, domain services, and pure helpers.

The remaining feature renderers are intentionally still in `app.js` for this first migration because they share many module-level dependencies. Extract each domain in a separate change with focused tests rather than moving code mechanically and risking behavior changes.
