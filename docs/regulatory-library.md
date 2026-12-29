# Regulatory Library — Design and source notes

## Purpose

The library is a source-of-truth registry for regulatory frameworks and official publications. It is intentionally separate from the control catalog and from AlEzz's internal applicability decision.

## Official source register

| Framework | Authority | Official page | Document / Rulebook |
|---|---|---|---|
| NCA ECC-2:2024 | NCA | https://nca.gov.sa/en/regulatory-documents/controls-list/ecc/ | https://cdn.nca.gov.sa/api/files/public/upload/86e09090-44e4-481f-bc28-355673607654_ECC--2024-EN.pdf |
| NCA CCC-2:2024 | NCA | https://nca.gov.sa/en/regulatory-documents/controls-list/ccc/ | https://cdn.nca.gov.sa/api/files/public/upload/6d5408a3-d8e6-4e96-963b-2c7198e5b7c2_CCC-2-2024-EN-.pdf |
| SAMA CSF | SAMA | https://www.rulebook.sama.gov.sa/en/cyber-security-framework-2 | https://www.rulebook.sama.gov.sa/en/entiresection/3837 |
| PDPL and Implementing Regulation | SDAIA | https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPL/ | https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPL2/ |

## Verified scope notes

### NCA ECC-2:2024

The official NCA document states that ECC applies to government agencies and their affiliated companies/entities, and private-sector entities that own, operate, or host Critical National Infrastructures (CNIs). NCA strongly encourages other entities in the Kingdom to leverage the controls as good practice. Do not convert that encouragement into a mandatory applicability decision.

The NCA ECC page showed a last update of 2026-07-19 when reviewed for this release.

### NCA CCC-2:2024

The official document describes CCC as applying to Cloud Service Providers (CSPs) and Cloud Service Tenants (CSTs) within its defined scope. In-scope CST categories include government entities and private-sector entities owning, operating, or hosting CNIs that use or plan to use cloud services. CSP scope is linked to serving in-scope CSTs.

Do not assume that any ordinary private company becomes subject to CCC solely because it uses SaaS or hosting. Review the exact CSP/CST scope in the official document.

The NCA CCC page showed a last update of 2026-06-24 when reviewed for this release.

### SAMA Cyber Security Framework

SAMA Rulebook displays the Cyber Security Framework with status **In-Force** and lists the scope categories on the framework page. The framework applies to SAMA-regulated Member Organizations, subject to the Rulebook's applicability details and exceptions. The Rulebook records Circular No. 381000091275 dated 2017-05-24.

SAMA CSF is included as a reference and standalone educational exercise. It is not assigned to AlEzz as an obligation unless its regulated status is independently established.

### Saudi PDPL

The SDAIA Knowledge Center provides the Personal Data Protection Law and its Implementing Regulation. Article 2 describes territorial scope, including processing in the Kingdom and processing of personal data relating to individuals residing in the Kingdom from outside the Kingdom, subject to statutory exclusions and further provisions.

For AlEzz, applicability assessment must consider actual processing activities, data subjects, territorial scope, controller/processor roles, and relevant statutory exclusions.

## Control ingestion gate

No official controls are included in the current release. Before a control can be added, capture its exact official identifier, section/page, source version, requirement summary, applicable entity type, and source link. Keep the official reference separate from TadreebBox's internal assessment.

## Mapping gate

Cross-framework mapping is intentionally deferred. When started, use explicit relationship types: Equivalent, Partially overlapping, Related but distinct, Not comparable, or No relationship identified. Every mapping must cite both source controls and include a rationale. Similar wording alone is not enough to claim equivalence.

## Disclaimer

This is an implementation note for a fictional learning/demo application. It is not legal advice, an official interpretation, a compliance opinion, or certification. Verify current official sources and obtain appropriate review before relying on real-world applicability decisions.
