import test from "node:test";
import assert from "node:assert/strict";
import { isAssetDefective, selectAssetRows, renderAssetsView } from "../src/modules/assets.js";

const bi = (ar, en) => ({ ar, en });
const translate = value => typeof value === "string" ? value : value?.en ?? value?.ar ?? "";
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const ltr = value => `<bdi dir="ltr">${escapeHtml(value)}</bdi>`;
const head = (...parts) => `<header>${parts.map(translate).join(" / ")}</header>`;

const assets = [
  { id: "AST-001", name: bi("منصة التعلم", "Learning Platform"), type: bi("بوابة API", "API Gateway"), owner: bi("المالك", "Owner A"), cls: bi("سري", "Confidential"), c: 4, i: 4, a: 4, rec: 4 },
  { id: "AST-005", name: bi("قاعدة بيانات المتدربين", "Trainee Database"), type: bi("قاعدة بيانات", "Database"), owner: bi("", ""), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 4, rec: 4 },
  { id: "AST-007", name: bi("خزانة المفاتيح", "Key Vault"), type: bi("بنية تحتية", "Infrastructure"), owner: bi("مالك", "Owner B"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 3, rec: 2 }
];

test("asset defect rule detects missing ownership and under-recorded criticality", () => {
  assert.equal(isAssetDefective(assets[0], translate), false);
  assert.equal(isAssetDefective(assets[1], translate), true);
  assert.equal(isAssetDefective(assets[2], translate), true);
});

test("asset selector returns all rows or only defective rows", () => {
  assert.deepEqual(selectAssetRows(assets, false, translate).map(asset => asset.id), ["AST-001", "AST-005", "AST-007"]);
  assert.deepEqual(selectAssetRows(assets, true, translate).map(asset => asset.id), ["AST-005", "AST-007"]);
});

test("asset view renders bilingual labels, defect states, and a safe record identifier", () => {
  const html = renderAssetsView({
    assets: [{ ...assets[0], id: 'AST-"001' }, ...assets.slice(1)],
    issuesOnly: true,
    t: translate,
    bi,
    esc: escapeHtml,
    ltr,
    head
  });

  assert.match(html, /Show Defects Only/);
  assert.match(html, /Trainee Database/);
  assert.match(html, /Key Vault/);
  assert.match(html, /Missing|Mismatch/);
  assert.match(html, /data-rec="AST-&quot;001"/);
  assert.doesNotMatch(html, /Learning Platform/);
});
