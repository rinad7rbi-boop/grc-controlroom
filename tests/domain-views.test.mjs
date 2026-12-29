import test from "node:test";
import assert from "node:assert/strict";
import { renderGovView, renderDocsView, renderObligationsView } from "../src/modules/governance.js";
import { renderRegulatoryView } from "../src/modules/regulatory.js";
import {
  renderControlsView, renderEvidenceView, renderSamaView, renderPrivacyView,
  renderAuditView, renderVendorsView, renderContinuityView, renderFinalAssessmentView
} from "../src/modules/assessment.js";

const bi = (ar, en) => ({ ar, en });
const t = value => typeof value === "string" ? value : value?.en ?? value?.ar ?? "";
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const ltr = value => `<bdi dir="ltr">${esc(value)}</bdi>`;
const head = (...parts) => `<header>${parts.map(t).join(" / ")}</header>`;
const base = { bi, t, esc, ltr, head };

test("governance renderer covers organization, committee, RACI, and SoD views", () => {
  assert.match(renderGovView({ ...base, curSub: "org" }), /Org Chart/);
  assert.match(renderGovView({ ...base, curSub: "com" }), /Invited Only/);
  assert.match(renderGovView({ ...base, curSub: "raci" }), /Double A/);
  assert.match(renderGovView({ ...base, curSub: "sod" }), /SoD Conflict/);
});

test("document and exception views preserve their seeded records", () => {
  const docs = [{ id: "DOC-01", title: bi("سياسة", "Policy"), type: bi("سياسة", "Policy"), approver: bi("الرئيس", "CEO"), nextReview: "2026-01-01", body: "Document body" }];
  const exceptions = [{ id: "EXC-01", ctrl: "CTRL-01", reason: bi("مبرر", "Reason"), expiry: "2026-01-01" }];
  assert.match(renderDocsView({ ...base, curSub: "library", SEED_DOCS: docs, TODAY: "2026-12-29", SEED_EXCEPTIONS: exceptions }), /Policy/);
  assert.match(renderDocsView({ ...base, curSub: "exceptions", SEED_DOCS: docs, TODAY: "2026-12-29", SEED_EXCEPTIONS: exceptions }), /Expired/);
});

test("obligations view keeps provisional applicability and deferred mapping caveats", () => {
  const rows = [{ id: "OBL-01", fw: "PDPL", entity: bi("الشركة", "Company"), status: "Assessment Required", just: bi("تحقق", "Verify") }];
  assert.match(renderObligationsView({ ...base, curSub: "register", SEED_OBLIGATIONS: rows }), /Assessment Required/);
  assert.match(renderObligationsView({ ...base, curSub: "map", SEED_OBLIGATIONS: rows }), /Cross-framework mapping is deferred/);
});

const frameworks = [
  { id: "NCA-ECC-2024", status: "Verified", acronym: "ECC", title: bi("الضوابط الأساسية", "Essential Controls"), authority: "NCA", kind: bi("ضوابط", "Controls"), version: "2:2024", applicability: bi("مشروط", "Conditional"), sourceUrl: "https://example.com/ecc", sourceUpdated: "2024", verifiedOn: "2026-12-01", documentUrl: "https://example.com/ecc.pdf", note: bi("ملاحظة", "Note") },
  { id: "NCA-CCC-2024", status: "Verified", acronym: "CCC", title: bi("الحوسبة السحابية", "Cloud Controls"), authority: "NCA", kind: bi("ضوابط", "Controls"), version: "2:2024", applicability: bi("مشروط", "Conditional"), sourceUrl: "https://example.com/ccc", sourceUpdated: "2024", verifiedOn: "2026-12-01", documentUrl: "https://example.com/ccc.pdf", note: bi("ملاحظة", "Note") },
  { id: "SAMA-CSF-2017", status: "Reference", acronym: "SAMA", title: bi("إطار ساما", "SAMA Framework"), authority: "SAMA", kind: bi("إطار", "Framework"), version: "2017", applicability: bi("مرجع", "Reference"), sourceUrl: "https://example.com/sama", sourceUpdated: "2017", verifiedOn: "2026-12-01", documentUrl: "https://example.com/sama.pdf", note: bi("ملاحظة", "Note") },
  { id: "SA-PDPL", status: "In Force", acronym: "PDPL", title: bi("حماية البيانات", "Personal Data Protection"), authority: "SDAIA", kind: bi("نظام", "Law"), version: "2023", applicability: bi("يتطلب تقييم", "Assessment required"), sourceUrl: "https://example.com/pdpl", sourceUpdated: "2023", verifiedOn: "2026-12-01", documentUrl: "https://example.com/pdpl.pdf", note: bi("ملاحظة", "Note") }
];

test("regulatory library renders frameworks, sources, and conditional applicability without asserting final scope", () => {
  assert.match(renderRegulatoryView({ ...base, curSub: "frameworks", REGULATORY_FRAMEWORKS: frameworks }), /Essential Controls/);
  assert.match(renderRegulatoryView({ ...base, curSub: "sources", REGULATORY_FRAMEWORKS: frameworks }), /Open document/);
  const applicability = renderRegulatoryView({ ...base, curSub: "applicability", REGULATORY_FRAMEWORKS: frameworks });
  assert.match(applicability, /Conditional \/ Undetermined/);
  assert.match(applicability, /No final applicability decision yet/);
});

test("controls, evidence, and SAMA renderers use supplied state and filters", () => {
  const controls = [{ id: "2-1", title: bi("سياسة", "Policy"), dom: bi("حوكمة", "Governance"), ev: "EV-01", self: "Implemented" }];
  const controlState = { ctrls: { "2-1": { st: "partial", ev: "EV-01" } } };
  assert.match(renderControlsView({ ...base, curSub: "library", ctrlQuery: "", SEED_CONTROLS: controls, state: controlState }), /Policy/);
  assert.match(renderControlsView({ ...base, curSub: "assess", ctrlQuery: "", SEED_CONTROLS: controls, state: controlState }), /value="partial" selected/);
  const evidence = [{ id: "EV-01", name: bi("سجل", "Log"), ctrl: "2-1", sys: "LMS", date: "", valid: false, text: "sample" }];
  assert.match(renderEvidenceView({ ...base, evQuery: "", SEED_EVIDENCE: evidence }), /Weak\/Rejected/);
  assert.match(renderSamaView({ ...base, curSub: "levels", SEED_SAMA: [], state: { sama: {} } }), /Maturity Levels/);
});

test("privacy, audit, vendors, and continuity views render without mutating state", () => {
  const privacyRows = [{ id: "PRV-01", act: bi("نشاط", "Activity"), ret: bi("5 سنوات", "5 years"), pol: bi("5 سنوات", "5 years"), xb: true, tia: false, sens: false }];
  assert.match(renderPrivacyView({ ...base, curSub: "ropa", SEED_ROPA: privacyRows, state: { breachAns: "" } }), /Yes — No TIA/);
  const audit = renderAuditView({ ...base, curSub: "wp1", SEED_WP1: [{ emp: "u1", last: "2026-01-01", dis: "2026-01-03" }], SEED_WP2: [], SEED_FINDING: [], state: { find: {} }, TODAY: "2026-12-29", daysBetween: (a, b) => 2 });
  assert.match(audit, /2d/);
  const vendor = { id: "V-05", name: bi("مورد", "Vendor"), svc: bi("SOC", "SOC"), loc: bi("خارج المملكة", "Outside KSA"), signed: "2026-01-01", risk: "2026-02-01", breach: false };
  assert.match(renderVendorsView({ ...base, SEED_VENDORS: [vendor], state: { vTier: { "V-05": "2" } } }), /Handover Gate: Blocked/);
  const continuity = renderContinuityView({ ...base, curSub: "bia", SEED_BIA: [{ id: "BIA-01", name: bi("عملية", "Process"), mtpd: 2, rto: 3, rpo: 1, bkp: 2 }], SEED_DR: [] });
  assert.match(continuity, /RTO &gt; MTPD/);
});

test("final assessment view labels its output as a demo management artifact", () => {
  const finalRows = [{ id: "F-01", ctrl: "2-1", title: bi("ضابط", "Control"), refs: [{ mod: "controls", sub: "library", id: "2-1", lbl: "2-1" }], exp: "implemented", hint: bi("راجع", "Review") }];
  const state = { finalSubmitted: false, fa: { "F-01": { st: "" } } };
  const html = renderFinalAssessmentView({
    ...base, state, SEED_FINAL: finalRows, SEED_RISKS: [], TODAY: "2026-12-29",
    calcCtrlMetrics: () => ({ pct: 50, gaps: 1, warn: 1, verified: 1 })
  });
  assert.match(html, /Demo management artifact/);
  assert.match(html, /F-01/);
  assert.match(html, /Draft — pending submission/);
});
