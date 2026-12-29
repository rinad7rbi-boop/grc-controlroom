# TadreebBox Engineering Audit

**Review date:** 2026-12-29  
**Review type:** Static repository and source-code review  
**Scope:** Current `main` branch, especially `index.html`, `data/regulatory-frameworks.json`, project documentation, and GitHub Pages workflow.

> This is an engineering review of the checked-in source, not a penetration test, legal review, accessibility certification, or complete browser-based QA. Findings should be verified with automated tests before being treated as resolved or exhaustive.

## 1. Executive assessment

**Current classification: portfolio-grade MVP / learning simulator prototype. Not production-ready.**

The project has a coherent product boundary, a substantial bilingual interface, useful simulated GRC workflows, browser persistence, import/export, and a deliberate separation between official regulatory references and illustrative legacy controls. The current static deployment model is appropriate for a single-user educational simulator.

The main engineering constraint is that the implementation has grown faster than its architecture. The app is a single HTML document containing layout, styling, seed data, state handling, rendering, and event wiring. This is workable for a prototype, but makes regression control, independent testing, and future extension harder.

No wholesale rewrite is recommended. Stabilize the current application first, then extract modules incrementally while preserving existing behavior.

## 2. Architecture and current data flow

### Current structure

- `index.html`: application shell, CSS, UI text, seed records, regulatory framework constants, state model, rendering functions, and event handlers.
- `data/regulatory-frameworks.json`: structured regulatory registry.
- `docs/`: product decisions and regulatory methodology.
- `.github/workflows/deploy.yml`: static GitHub Pages deployment.

### Observed data flow

```mermaid
flowchart TD
    A[Seed data and in-file constants] --> B[defaultState]
    C[Browser localStorage] --> D[loadState]
    E[User JSON import] --> F[JSON.parse]
    D --> G[sanitizeState]
    F --> G
    B --> G
    G --> H[Global mutable state]
    H --> I[Module render functions]
    I --> J[DOM via innerHTML]
    K[User interactions] --> H
    K --> L[saveState]
    L --> C
    M[regulatory-frameworks.json] -. currently separate registry .-> N[Not wired as runtime source]
```

### Architectural implications

1. The regulatory registry is duplicated: the JSON registry exists alongside in-file `REGULATORY_FRAMEWORKS` data. These can diverge.
2. Rendering, state transitions, calculations, and persistence are coupled in one script.
3. State is global and mutable; module functions directly read and write it.
4. There is no explicit service/repository boundary for persistence or data access.
5. The app is static and local-first. There is no backend, account system, server-side authorization, or shared audit log. This is acceptable for the declared demo scope, but not for real organizational GRC records.

## 3. What is already working in the architecture

- The product README clearly describes a learning/demo application and warns against entering real personal or confidential information.
- The regulatory library distinguishes official references from illustrative control examples and does not claim certification or legal interpretation.
- `sanitizeState()` rebuilds a known default shape and only accepts selected fields and bounded values from persisted/imported data.
- Imported JSON is size-limited to 1 MiB before parsing.
- Dynamic values in many visible render paths are passed through an `esc()` helper.
- External regulatory links use `target="_blank"` with `rel="noopener noreferrer"`.
- The UI has a shared CSS token layer, common layout patterns, and Arabic/English direction switching.
- The static architecture avoids introducing an unnecessary backend for the current single-user learning use case.

## 4. Findings and risk register

| ID | Priority | Finding | Engineering impact | Recommended action |
|---|---|---|---|---|
| ENG-01 | P1 | One large `index.html` contains UI, data, state, persistence, and business logic. | High change coupling; hard to test and review. | Extract ES modules incrementally, beginning with state/persistence and data. |
| ENG-02 | P1 | Regulatory framework data is duplicated in JSON and in-file constants. | Source-of-truth drift; updates may display inconsistently. | Make the JSON registry authoritative and load it at runtime with validation and a clear error state. |
| ENG-03 | P1 | No automated test suite or quality gate is present in the reviewed repository. | Regressions can be deployed without detection. | Add syntax, JSON/schema, unit, and browser smoke tests before refactoring. |
| ENG-04 | P1 | State is persisted locally; `saveState()` suppresses storage errors. | Users may assume progress was saved when storage is unavailable/full. | Surface a non-sensitive save status; test quota/private-mode failures; document local-only persistence. |
| ENG-05 | P1 | A schema version is written to storage/export, but the reviewed sanitizer does not apply explicit versioned migrations. | Future state changes may silently discard or misinterpret old data. | Add version detection and sequential migration functions; reject unsupported future versions safely. |
| ENG-06 | P1 | `innerHTML` is used as the primary rendering mechanism in many modules. | Every interpolated value must be context-escaped correctly; future features can introduce DOM injection. | Inventory sinks; centralize safe DOM/template helpers; use `textContent` for plain text and allowlisted attributes. Add XSS regression tests. |
| ENG-07 | P2 | Business rules and calculations are embedded in render functions. | Logic is difficult to test without rendering the whole page. | Move risk scoring, evidence scoring, applicability logic, and status transitions into pure functions. |
| ENG-08 | P2 | Global mutable state and module-level UI variables are shared across renderers. | Hidden dependencies and state leakage between navigation paths. | Introduce a small store with explicit actions/selectors; keep UI state separate from domain state. |
| ENG-09 | P2 | CSP allows inline scripts and styles (`unsafe-inline`). | Weakens defense-in-depth if an injection defect is introduced. | After extracting JS/CSS, move to external assets and a stricter CSP; test the policy against all required resources. |
| ENG-10 | P2 | Accessibility behavior needs a dedicated pass. | Keyboard and assistive-technology users may miss state, modal, and search interactions. | Add labels, accessible names, modal focus management, Escape handling, live announcements, and contrast/keyboard tests. |
| ENG-11 | P2 | Deployment workflow uploads the repository root and does not run tests first. | Unnecessary files may be published; deployment is not gated by quality checks. | Publish an explicit site artifact and add a required validation job before deploy. |
| ENG-12 | P3 | Regulatory source verification metadata is maintained separately from application constants. | Verification dates and scope notes can become inconsistent. | Load one registry source; validate required fields and add a repeatable source-review checklist. |

### Important security boundary

The current product is a local learning simulator. Browser storage is not suitable for secrets or real evidence; client-side state is user-controlled and cannot provide trustworthy audit evidence. Do not add real organizational records, personal data, credentials, or confidential documents to this deployment.

The use of `innerHTML` is a review priority, not proof of an exploitable XSS vulnerability. Most inspected dynamic display paths use escaping, but a full context-by-context sink audit and regression tests are needed before making a security assurance claim.

## 5. Recommended target architecture

Keep the static deployment for now. Introduce modules without adopting a framework unless a later product requirement justifies one.

```text
/
├── index.html
├── assets/
│   ├── css/
│   │   ├── tokens.css
│   │   ├── layout.css
│   │   └── components.css
│   └── js/
│       ├── app.js
│       ├── state/
│       │   ├── store.js
│       │   ├── persistence.js
│       │   └── migrations.js
│       ├── domain/
│       │   ├── risk-scoring.js
│       │   ├── evidence-scoring.js
│       │   └── applicability.js
│       ├── data/
│       │   ├── seed-data.js
│       │   └── regulatory-registry.js
│       ├── modules/
│       │   ├── dashboard.js
│       │   ├── assets.js
│       │   ├── risks.js
│       │   ├── governance.js
│       │   ├── regulatory.js
│       │   └── assessment.js
│       ├── components/
│       └── utils/
├── data/
│   └── regulatory-frameworks.json
├── tests/
│   ├── unit/
│   └── e2e/
└── docs/
```

This is a target, not a request to move every file at once. Keep the current page working after each extraction.

## 6. Prioritized refactoring backlog

### P0 — Establish a safe baseline

1. Capture the current app behavior as a smoke-test checklist: initial load, Arabic/English toggle, RTL/LTR, dark/light theme, navigation, sandbox/guided mode, persistence, import/export, reset, and regulatory library.
2. Run a browser pass at desktop and mobile widths; record console errors and broken interactions.
3. Add automated checks for JavaScript syntax and JSON validity.
4. Add tests for `sanitizeState()`, allowed enum values, numeric bounds, and import size/type handling.
5. Confirm GitHub Pages deployment succeeds from a clean push.

**Exit criteria:** baseline checks pass and the current behavior is documented before structural changes begin.

### P1 — Separate data and persistence

1. Make `data/regulatory-frameworks.json` the only framework registry source.
2. Add registry validation (required identifiers, version, authority, source URLs, verification date, scope and applicability fields).
3. Move default state, sanitization, persistence, and migrations into dedicated modules.
4. Implement schema-version migrations; preserve existing user progress.
5. Replace silent persistence failures with a visible, non-blocking status.

**Exit criteria:** existing saved data remains readable; import/export round-trips; the UI reads the same framework data as the JSON registry.

### P2 — Separate domain logic from rendering

1. Extract pure functions for risk scoring, evidence weighting, assessment readiness, and applicability triage.
2. Add unit tests for boundary values and expected scenarios.
3. Introduce explicit state actions and selectors rather than direct mutation throughout the UI.
4. Extract modules one at a time, keeping IDs and existing user-facing flows stable.

**Exit criteria:** domain logic can be tested without DOM rendering; module navigation and progress remain unchanged.

### P3 — Security and accessibility hardening

1. Complete an inventory of every `innerHTML` assignment and the origin/context of each interpolation.
2. Replace avoidable HTML string insertion with safe DOM APIs; test imported strings containing HTML-like payloads.
3. Move inline JS/CSS out of the document and tighten CSP only after confirming all resources still load.
4. Review accessible labels, focus order, modal focus trap/return, Escape behavior, search announcements, and contrast.

**Exit criteria:** no unreviewed dynamic HTML sinks; security and keyboard regression tests pass.

### P4 — CI/CD and release discipline

1. Add a validation job for syntax, JSON, unit tests, and browser smoke tests.
2. Make deployment depend on validation.
3. Upload only the intended static site files.
4. Add a short release checklist and document rollback/recovery steps.

**Exit criteria:** a failed validation cannot publish a new release; deployment is repeatable and observable.

## 7. Suggested test matrix

| Area | Test cases |
|---|---|
| State | Empty storage, malformed JSON, old schema, future schema, invalid enums, out-of-range numbers |
| Import/export | Valid round-trip, malformed file, oversized file, unknown fields, HTML-like strings |
| Navigation | Every sidebar item, every subtab, deep links/search result navigation, return from final assessment |
| Localization | Arabic RTL, English LTR, mixed identifiers, date and number direction |
| Calculations | Minimum/maximum risk values, missing evidence, partial evidence, N/A handling, readiness thresholds |
| Persistence | Save/reload, reset, unavailable storage, quota failure |
| Accessibility | Keyboard-only navigation, focus visibility, modal focus, screen-reader names, zoom/reflow |
| Deployment | Validation failure blocks deploy; successful main-branch deployment serves the expected app |

## 8. Refactoring rules to avoid breaking the current app

- Do not redesign the UI during architecture extraction.
- Do not change seed record IDs or persisted state keys without a migration.
- Do not mix official regulatory controls into legacy illustrative seed data.
- Do not add authentication/backend complexity until multi-user or real-record requirements exist.
- Make one structural change per commit and keep the app deployable after each change.
- Add tests before moving logic, then move the tested logic unchanged.

## 9. Recommended first implementation slice

Start with **P0 baseline tests + P1 regulatory registry single-source-of-truth**. This is the highest-value, lowest-risk first slice: it improves confidence and removes a known data-drift risk without rewriting the interface.

**Audit conclusion:** TadreebBox is a credible portfolio MVP with good product boundaries. The next professional step is engineering discipline—tests, one source of truth, explicit state migrations, and safer rendering—not more features or a framework rewrite.

## 10. Implementation status — 2026-12-29

The first stabilization slice has now been implemented on `main`:

- Added a Node.js baseline suite for inline-script syntax, required application contracts, registry metadata, and the deferred-control boundary.
- Added a GitHub Actions validation job. Pages deployment depends on validation and publishes only `index.html`, `data/`, and `.nojekyll`.
- Made `data/regulatory-frameworks.json` the canonical framework registry.
- Added `scripts/build-regulatory-registry.mjs` to validate required fields, unique IDs, HTTPS source links, and the explicit no-control-import boundary, then generate `data/regulatory-frameworks.js`.
- Updated the app to consume the generated registry rather than a second in-file framework array. The generated file is committed so the static site does not need a runtime fetch or build step.
- Extracted `defaultState()`, `sanitizeState()`, `loadState()`, and `saveState()` into `assets/js/state-manager.js` behind a small injected dependency boundary. The persisted key and schema version are unchanged.
- Added isolated tests for default-state shape, invalid values, bounded fields, malformed/unavailable storage, and serialization.

**Remaining P0 work:** browser-based smoke tests, manual desktop/mobile interaction checks, accessibility checks, and behavioral unit tests for `sanitizeState()` and import/export are still outstanding. The current baseline is a static/syntax and data-contract suite, not full functional QA.

**Remaining P1 work:** explicit schema-version migrations are not implemented yet, and persistence failures are still swallowed rather than surfaced in the UI. The extracted manager preserves the existing localStorage key and schema version; migration and save-status behavior should be handled in a separate, tested change.
