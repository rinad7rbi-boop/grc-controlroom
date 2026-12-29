/**
 * Risk-domain view renderer.
 *
 * Pure view generation only: the application shell owns DOM events,
 * persistence, notifications, and navigation.
 */

export function renderRiskView({
  sub: selectedSub,
  riskFilter,
  risks: SEED_RISKS,
  pending: SEED_PENDING,
  kris: SEED_KRIS,
  state,
  today: TODAY,
  t,
  bi,
  esc,
  ltr,
  head,
  riskLvl,
  lvlBadge,
  lvlText,
  fmtSAR
}) {
  const sub = selectedSub || "register";
  const tabs = [
    ["register", bi("سجل المخاطر", "Risk Register")],
    ["pending", bi("بانتظار التقييم", "Pending (6)")],
    ["criteria", bi("المعايير والمصفوفة", "Criteria & Matrix")],
    ["appetite", bi("شهية المخاطر", "Risk Appetite")],
    ["kri", bi("مؤشرات المخاطر", "KRIs")],
    ["ale", bi("التحليل الكمي ALE", "Quantitative ALE")]
  ];
  let body = "";
  if (sub === "register") {
    const fl = ["All", "Open", "Accepted", "Overdue"];
    const flLbl = { All: bi("الكل", "All"), Open: bi("مفتوحة", "Open"), Accepted: bi("مقبولة", "Accepted"), Overdue: bi("متأخرة", "Overdue") };
    const rows = SEED_RISKS.filter(r => riskFilter === "All" || (riskFilter === "Overdue" ? r.status === "Open" && r.due < TODAY : r.status === riskFilter));
    body = `<div class="card"><div class="filters">${fl.map(f => `<button class="btn chip${riskFilter === f ? " active" : ""}" type="button" data-rf="${f}">${esc(t(flLbl[f]))}</button>`).join("")}</div>
      <div class="table-wrap"><table>
        <thead><tr><th>ID</th><th>${esc(t(bi("المخاطرة", "Risk")))}</th><th>L×I</th><th>${esc(t(bi("المستوى", "Level")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th>${esc(t(bi("الموعد", "Due")))}</th><th>${esc(t(bi("ملاحظة", "Note")))}</th></tr></thead>
        <tbody>${rows.map(r => {
          const sc = r.l * r.i, lv = riskLvl(sc), ov = r.status === "Open" && r.due !== "—" && r.due < TODAY;
          return `<tr data-rec="${r.id}"><td>${ltr(r.id)}</td><td><strong>${esc(t(r.title))}</strong></td><td>${ltr(`${r.l}×${r.i}=${sc}`)}</td>
            <td><span class="badge ${lvlBadge(lv)}">${lvlText(lv)}</span></td>
            <td><span class="badge ${r.status === "Accepted" ? "blue" : "amber"}">${esc(t(r.status === "Accepted" ? bi("مقبولة", "Accepted") : bi("مفتوحة", "Open")))}</span></td>
            <td>${ov ? `<span class="badge red">${ltr(r.due)}</span>` : ltr(r.due)}</td><td style="font-size:12px">${esc(t(r.note))}</td></tr>`;
        }).join("")}</tbody>
      </table></div></div>`;
  } else if (sub === "pending") {
    body = `<div class="card"><div class="table-wrap"><table>
      <thead><tr><th>ID</th><th>${esc(t(bi("المخاطرة والتكرار", "Risk & Frequency")))}</th><th>${esc(t(bi("أبعاد الأثر", "Impact Dims")))}</th><th>L / I</th><th>${esc(t(bi("فحص", "Check")))}</th></tr></thead>
      <tbody>${SEED_PENDING.map(p => {
        const s = state.pend[p.id], sc = s.l && s.i ? s.l * s.i : 0, ok = s.chk && s.l === p.expL && s.i === p.expI;
        return `<tr data-rec="${p.id}"><td>${ltr(p.id)}</td><td><strong>${esc(t(p.title))}</strong><div style="font-size:11.5px;color:var(--muted)">${esc(t(p.freq))}</div></td>
          <td>${ltr(p.dims.join("/"))}</td>
          <td><select class="field pl" data-id="${p.id}"><option value="">L</option>${[1,2,3,4,5].map(v => `<option value="${v}"${s.l===v?" selected":""}>${v}</option>`).join("")}</select>
          <select class="field pi" data-id="${p.id}"><option value="">I</option>${[1,2,3,4,5].map(v => `<option value="${v}"${s.i===v?" selected":""}>${v}</option>`).join("")}</select>
          ${sc ? `<span class="badge ${lvlBadge(riskLvl(sc))}">${sc}</span>` : ""}</td>
          <td><button class="btn sm primary cp" type="button" data-id="${p.id}">${esc(t(bi("تحقق", "Check")))}</button> ${s.chk ? (ok ? `<span class="badge green">✓</span>` : `<span class="badge red">×</span>`) : ""}</td></tr>`;
      }).join("")}</tbody>
    </table></div></div>`;
  } else if (sub === "criteria") {
    body = `<div class="card"><h2>${esc(t(bi("حاسبة المصفوفة 5×5", "5×5 Matrix Calculator")))}</h2>
      <div class="heatmap">${[5,4,3,2,1].map(imp => `<div class="hm-axis ltr-token">${imp}</div>` + [1,2,3,4,5].map(lik => {
        const sc = lik * imp, cls = sc >= 16 ? "hm-crit" : sc >= 10 ? "hm-high" : sc >= 5 ? "hm-med" : "hm-low";
        return `<div class="hm-cell ${cls} ltr-token">${sc}</div>`;
      }).join("")).join("")}<div></div>${[1,2,3,4,5].map(l => `<div class="hm-axis ltr-token">${l}</div>`).join("")}</div></div>`;
  } else if (sub === "appetite") {
    body = `<div class="card"><h2>${esc(t(bi("صلاحية قبول المخاطر", "Risk Acceptance Authority")))}</h2><div class="table-wrap"><table>
      <thead><tr><th>${esc(t(bi("المستوى", "Level")))}</th><th>${esc(t(bi("الدرجة", "Score")))}</th><th>${esc(t(bi("صاحب الصلاحية", "Approver")))}</th></tr></thead>
      <tbody>
        <tr><td><span class="badge green">${lvlText("Low")}</span></td><td>${ltr("1–4")}</td><td>${esc(t(bi("قائدة GRC", "GRC Lead")))}</td></tr>
        <tr><td><span class="badge blue">${lvlText("Medium")}</span></td><td>${ltr("5–9")}</td><td>${esc(t(bi("الرئيس التنفيذي", "CEO")))}</td></tr>
        <tr><td><span class="badge amber">${lvlText("High")}</span></td><td>${ltr("10–15")}</td><td>${esc(t(bi("الرئيس التنفيذي", "CEO")))}</td></tr>
        <tr><td><span class="badge red">${lvlText("Critical")}</span></td><td>${ltr("16–25")}</td><td>${esc(t(bi("مجلس الإدارة / اللجنة", "Board Risk Committee")))}</td></tr>
      </tbody></table></div></div>`;
  } else if (sub === "kri") {
    body = `<div class="card"><div class="table-wrap"><table>
      <thead><tr><th>ID</th><th>${esc(t(bi("المؤشر", "Indicator")))}</th><th>${esc(t(bi("القيمة", "Value")))}</th><th>${esc(t(bi("الحد", "Threshold")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th></tr></thead>
      <tbody>${SEED_KRIS.map(k => `<tr><td>${ltr(k.id)}</td><td>${esc(t(k.name))}</td><td>${ltr(k.val)}</td><td>${ltr(k.thr)}</td><td>${k.breach ? `<span class="badge red">${esc(t(bi("متجاوز", "Breached")))}</span>` : `<span class="badge green">${esc(t(bi("سليم", "OK")))}</span>`}</td></tr>`).join("")}</tbody>
    </table></div></div>`;
  } else {
    const a = state.ale, sle = a.av * (a.ef / 100), ale = sle * a.aro, res = ale * (1 - a.red / 100), ben = ale - res - a.cost;
    body = `<div class="grid-2"><div class="card">
      <div class="grid-2">
        <div><label>${esc(t(bi("قيمة الأصل (SAR)", "AV (SAR)")))}</label><input class="field" id="aAv" type="number" value="${a.av}" style="width:100%"></div>
        <div><label>${esc(t(bi("معامل التعرض %", "EF %")))}</label><input class="field" id="aEf" type="number" value="${a.ef}" style="width:100%"></div>
        <div><label>${esc(t(bi("معدل الحدوث ARO", "ARO")))}</label><input class="field" id="aAro" type="number" step="0.1" value="${a.aro}" style="width:100%"></div>
        <div><label>${esc(t(bi("تكلفة الضابط", "Control Cost")))}</label><input class="field" id="aCost" type="number" value="${a.cost}" style="width:100%"></div>
        <div><label>${esc(t(bi("نسبة الخفض %", "Mitigation %")))}</label><input class="field" id="aRed" type="number" value="${a.red}" style="width:100%"></div>
      </div></div>
      <div class="card"><div class="grid-2">
        <div class="kpi"><span>SLE</span><strong id="oSle">${ltr(fmtSAR(sle))}</strong></div>
        <div class="kpi"><span>ALE</span><strong id="oAle">${ltr(fmtSAR(ale))}</strong></div>
        <div class="kpi"><span>${esc(t(bi("المتبقي", "Residual")))}</span><strong id="oRes">${ltr(fmtSAR(res))}</strong></div>
        <div class="kpi"><span>${esc(t(bi("صافي الفائدة", "Net Benefit")))}</span><strong id="oBen" style="color:${ben >= 0 ? "var(--green)" : "var(--red)"}">${ltr(fmtSAR(ben))}</strong></div>
      </div></div></div>`;
  }
  return head(
    bi("المخاطر والأصول", "Risk & Assets"),
    bi("المخاطر", "Risks"),
    bi("التقييم والسجل والمؤشرات والتحليل الكمي ALE.", "Assessment, register, appetite, KRIs, and ALE.")
  ) + `<div class="subtabs">${tabs.map(x => `<button class="subtab${sub === x[0] ? " active" : ""}" type="button" data-sub="${x[0]}">${esc(t(x[1]))}</button>`).join("")}</div>${body}`;
}
