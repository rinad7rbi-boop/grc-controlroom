# Source architecture

The browser application uses native JavaScript ES modules and an external stylesheet. No bundler or UI framework is required.

- `app.js`: application entrypoint and current UI orchestration.
- `styles.css`: extracted application stylesheet.
- `state/store.js`: state-manager factory and state validation.
- `state/persistence.js`: localStorage read/write boundary.
- `state/migrations.js`: schema-version gate; future versions are never overwritten automatically.
- `modules/regulatory.js`: validated loader and adapter for the authoritative JSON registry.
- `modules/assets.js`: DOM-agnostic asset inventory renderer and ownership/criticality defect selector.
- `modules/risks.js`: DOM-agnostic risk register, assessment, matrix, appetite, KRI, and ALE view renderer.
- `modules/governance.js`: governance, document library, and provisional obligations views.
- `modules/assessment.js`: controls, evidence, SAMA, privacy, audit, vendor, continuity, and final-assessment views.
- `modules/regulatory.js`: validated framework registry loader and regulatory library views.

Feature renderers remain in `app.js` in this first migration because they share many module-level dependencies. Extract domains one at a time with focused tests; do not move code mechanically.
