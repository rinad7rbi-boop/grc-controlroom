# TadreebBox

**TadreebBox** is a bilingual (Arabic/English), browser-based GRC learning and readiness simulator built around a fictional Saudi training company: **AlEzz Training Company (شركة العز للتدريب)**.

> Learning/demo application only. It is not a compliance certification tool, legal opinion, or substitute for reviewing current official regulatory documents.

## Included in this release

- Arabic and English interface with RTL/LTR switching.
- Free Sandbox and Guided Lab modes.
- Synthetic GRC records for assets, risks, governance, documents, evidence, privacy, vendors, continuity, and assurance exercises.
- Regulatory Library with NCA ECC-2:2024, NCA CCC-2:2024, SAMA CSF, and Saudi PDPL / Implementing Regulation.
- Framework cards, official-source register, and preliminary applicability view.
- Local browser storage and JSON import/export.

## Regulatory boundaries

- No official control rows have been imported. The legacy control examples in the simulator are illustrative training data, not official regulatory requirements.
- No cross-framework control mapping is included. Mapping is deferred until each official control is extracted, verified against its source, and assigned an applicability basis.
- ECC is not automatically applicable to every Saudi private company. NCA describes its scope and encourages other entities to leverage the controls as good practice.
- CCC scope must be assessed using the CSP/CST definitions and in-scope customer categories in the official document. Ordinary use of SaaS or hosting does not by itself establish applicability.
- SAMA CSF is retained as a reference and standalone learning exercise. AlEzz is not assumed to be a SAMA-regulated Member Organization.
- PDPL applicability depends on actual personal-data processing and statutory scope. The app does not make a final legal determination for AlEzz.

## Run locally

The app remains a static site with no runtime build step or backend. The generated browser registry is committed so the app can run directly as a static site.

When editing regulatory framework metadata, update only `data/regulatory-frameworks.json`, then regenerate and verify the browser file:

```bash
npm run build:registry
npm test
```

1. Clone or download the repository.
2. Serve the repository folder with a local HTTP server. ES modules and the JSON registry require HTTP; opening index.html directly with file:// is not supported.
3. Example: python -m http.server 8000, then open http://localhost:8000.

## Data and privacy

- Demo state is stored in browser localStorage.
- Import/export uses JSON files selected or downloaded by the user.
- No backend API or account authentication is implemented.
- Company, people, asset, risk, and evidence records are fictional. Do not enter real personal, confidential, or regulated data.

## Repository layout

- index.html — application
- data/regulatory-frameworks.json — canonical structured framework/source registry
- data/regulatory-frameworks.js — generated browser data; do not edit manually
- scripts/build-regulatory-registry.mjs — validates and generates the browser registry from JSON
- assets/js/state-manager.js — state validation and local persistence manager
- tests/baseline.test.mjs — static application and registry checks
- tests/state-manager.test.mjs — state validation and persistence tests
- docs/regulatory-library.md — source scope and ingestion rules
- docs/decisions.md — identity and scenario assumptions

## Next phase (deferred)

1. Extract official control identifiers and source locations from each selected document.
2. Verify each control against the latest official version and retain page/section references.
3. Add applicability criteria and evidence requirements per control.
4. Build the cross-framework mapping table only after control-level verification.

## Source verification snapshot

Official source links were reviewed on 2026-12-29. NCA page update dates and SAMA Rulebook status are recorded where explicitly shown by the source. The verification date is not a guarantee that no later update has been published; re-check official sources before operational use.
