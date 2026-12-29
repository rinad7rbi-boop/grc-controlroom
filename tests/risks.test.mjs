import test from "node:test";
import assert from "node:assert/strict";
import { renderRiskView } from "../src/modules/risks.js";

const bi = (ar, en) => ({ ar, en });
const t = value => typeof value === "string" ? value : value?.en ?? value?.ar ?? "";
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const ltr = value => `<bdi dir="ltr">${esc(value)}</bdi>`;
const head = (...parts) => `<header>${parts.map(t).join(" / ")}</header>`;
const riskLvl = score => score >= 16 ? "Critical" : score >= 10 ? "High" : score >= 5 ? "Medium" : "Low";
const lvlBadge = level => ({ Critical: "red", High: "amber", Medium: "blue", Low: "green" })[level];
const lvlText = level => level;
const fmtSAR = value => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);

const risks = [
  { id: "RSK-01", title: bi("خطر مرتفع", "High risk"), l: 4, i: 4, status: "Open", due: "2026-12-01", note: bi("متأخر", "Overdue") },
  { id: "RSK-02", title: bi("خطر مقبول", "Accepted risk"), l: 2, i: 2, status: "Accepted", due: "2027-02-01", note: bi("مقبول", "Accepted") }
];
const pending = [
  { id: "P-01", title: bi("خطر قيد التقييم", "Pending risk"), freq: bi("شهري", "Monthly"), dims: ["C", "I"], expL: 3, expI: 4 }
];
const kris = [{ id: "KRI-01", name: bi("تجاوز التحديثات", "Patch backlog"), val: "8", thr: "≤ 3", breach: true }];
const state = {
  pend: { "P-01": { l: 3, i: 4, chk: true } },
  ale: { av: 100000, ef: 50, aro: 2, red: 25, cost: 10000 }
};
const deps = { t, bi, esc, ltr, head, riskLvl, lvlBadge, lvlText, fmtSAR, risks, pending, kris, state, today: "2026-12-29", riskFilter: "All" };
const render = sub => renderRiskView({ ...deps, sub });

test("risk register renders risk score and filters overdue items", () => {
  const all = render("register");
  assert.match(all, /RSK-01/);
  assert.match(all, /4×4=16/);
  assert.match(all, /Accepted risk/);
  const overdue = renderRiskView({ ...deps, sub: "register", riskFilter: "Overdue" });
  assert.match(overdue, /RSK-01/);
  assert.doesNotMatch(overdue, /RSK-02/);
});

test("pending assessment renders saved inputs and check state", () => {
  const html = render("pending");
  assert.match(html, /Pending risk/);
  assert.match(html, /class="badge green">✓/);
  assert.match(html, /value="3" selected/);
});

test("criteria, appetite, and KRI views render their expected content", () => {
  assert.match(render("criteria"), /5×5 Matrix Calculator/);
  assert.match(render("appetite"), /Board Risk Committee/);
  const kri = render("kri");
  assert.match(kri, /Patch backlog/);
  assert.match(kri, /Breached/);
});

test("ALE view calculates and displays SLE, ALE, residual, and net benefit", () => {
  const html = render("ale");
  assert.match(html, /id="oSle"/);
  assert.match(html, /50,000/);
  assert.match(html, /100,000/);
  assert.match(html, /75,000/);
  assert.match(html, /15,000/);
});
